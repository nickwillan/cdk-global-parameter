import * as path from 'node:path';
import { ArnFormat, CustomResource, Duration, RemovalPolicy, Stack, Token } from 'aws-cdk-lib';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { StringParameter, type StringParameterProps } from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

/**
 * Properties for the GlobalStringParameter construct.
 */
export interface GlobalStringParameterProps {
  /**
   * An existing String Parameter to use instead of creating one. The replicas still use `parameterProps`.
   *
   * @default - a new parameter is created from `parameterProps`
   */
  readonly existingStringParamObj?: StringParameter;

  /**
   * The properties of the parameter. `parameterName` and `stringValue` are required.
   */
  readonly parameterProps: StringParameterProps;

  /**
   * Tags for the replicas, for example `[{ Key: 'team', Value: 'platform' }]`.
   * They are set when a replica is created. Later changes do not reach existing replicas.
   *
   * @default - no tags
   */
  readonly tags?: { [key: string]: string }[];

  /**
   * The regions to replicate the parameter to. Must not include the region of the parameter itself.
   */
  readonly replicaRegions: string[];

  /**
   * What happens to a replica when it is removed from the stack, or the parameter is renamed.
   * This does not affect the parameter in the primary region.
   *
   * @default RemovalPolicy.DESTROY
   */
  readonly removalPolicy?: RemovalPolicy;

  /**
   * Take over parameters that already exist in the replica regions, and overwrite their values.
   * While this is on, replicas are not deleted. Turn it off after the deployment that takes them over.
   *
   * @default false - the deployment fails if a parameter with the same name already exists
   */
  readonly adoptExistingReplicas?: boolean;
}

/**
 * Creates an SSM String Parameter and replicates it to other regions.
 */
export class GlobalStringParameter extends Construct {
  /**
   * The parameter in the primary region.
   */
  public readonly stringParameter: StringParameter;

  constructor(scope: Construct, id: string, props: GlobalStringParameterProps) {
    super(scope, id);

    const { parameterName, stringValue, description, tier, dataType, allowedPattern } = props.parameterProps;

    if (!parameterName) {
      throw new Error('parameterName must be specified');
    }

    if (!stringValue) {
      throw new Error('stringValue must be specified');
    }

    if (!props.replicaRegions || props.replicaRegions.length === 0) {
      throw new Error('At least one region must be specified');
    }

    // A stack without an explicit region is deployed to the region of the CLI, if that is known.
    const parameterRegion = props.existingStringParamObj?.env.region ?? Stack.of(this).region;
    const currentRegion = Token.isUnresolved(parameterRegion) ? process.env.CDK_DEFAULT_REGION : parameterRegion;
    if (currentRegion && props.replicaRegions.includes(currentRegion)) {
      throw new Error('The current region cannot be included in the replicaRegions list');
    }

    this.stringParameter =
      props.existingStringParamObj ?? new StringParameter(this, 'GlobalSSMParameter', props.parameterProps);

    // Each construct has its own function, so that its role can't reach the replicas of others.
    const replicaFunction = new LambdaFunction(this, 'ReplicaFunction', {
      description: 'Replicates an SSM parameter to other regions',
      runtime: Runtime.NODEJS_26_X,
      architecture: Architecture.ARM_64,
      code: Code.fromAsset(path.join(__dirname, 'lambda')),
      handler: 'index.handler',
      memorySize: 256,
      timeout: Duration.minutes(2),
      logGroup: new LogGroup(this, 'ReplicaFunctionLogGroup', {
        removalPolicy: RemovalPolicy.DESTROY,
        retention: RetentionDays.ONE_WEEK,
      }),
    });

    replicaFunction.addToRolePolicy(
      new PolicyStatement({
        actions: ['ssm:PutParameter', 'ssm:AddTagsToResource'],
        resources: props.replicaRegions.flatMap((region) => this.parameterArns(region, parameterName)),
      }),
    );
    // CloudFormation deletes the old replica of a renamed parameter after it has updated this policy, so these
    // actions can't be limited to the new name. Deletes are limited to parameters that this construct created.
    const allParameters = props.replicaRegions.flatMap((region) => this.parameterArns(region, '*'));
    replicaFunction.addToRolePolicy(
      new PolicyStatement({ actions: ['ssm:ListTagsForResource'], resources: allParameters }),
    );
    replicaFunction.addToRolePolicy(
      new PolicyStatement({
        actions: ['ssm:DeleteParameter'],
        resources: allParameters,
        conditions: { StringLike: { 'aws:ResourceTag/cdk-global-parameter:owner': '*' } },
      }),
    );

    for (const region of props.replicaRegions) {
      new CustomResource(this, `Replica-${region}`, {
        resourceType: 'Custom::GlobalStringParameterReplica',
        serviceToken: replicaFunction.functionArn,
        // Without this, CloudFormation waits an hour if the function can't respond at all.
        serviceTimeout: Duration.minutes(5),
        removalPolicy: props.removalPolicy ?? RemovalPolicy.DESTROY,
        properties: {
          Region: region,
          Name: parameterName,
          Value: stringValue,
          Description: description,
          Tier: tier,
          DataType: dataType,
          AllowedPattern: allowedPattern,
          Tags: props.tags,
          AdoptExisting: props.adoptExistingReplicas ?? false,
        },
      });
    }
  }

  private parameterArns(region: string, parameterName: string): string[] {
    const arn = (resource: string) =>
      Stack.of(this).formatArn({ service: 'ssm', region, resource, arnFormat: ArnFormat.NO_RESOURCE_NAME });

    // The ARN of `/my/name` is `parameter/my/name`, and the ARN of `name` is `parameter/name`.
    // Allow both forms if the name is only known during the deployment.
    if (Token.isUnresolved(parameterName)) {
      return [arn(`parameter${parameterName}`), arn(`parameter/${parameterName}`)];
    }
    return [arn(`parameter/${parameterName.replace(/^\//, '')}`)];
  }
}
