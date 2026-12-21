import { App, Fn, RemovalPolicy, Stack } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { ParameterDataType, ParameterTier, StringParameter } from 'aws-cdk-lib/aws-ssm';
import { GlobalStringParameter, type GlobalStringParameterProps } from '../src/index';

const env = { account: '111111111111', region: 'ca-central-1' };
const parameterProps = { parameterName: '/my/parameter', stringValue: 'my-value' };

function synth(props: Partial<GlobalStringParameterProps> = {}): Template {
  const stack = new Stack(new App(), 'TestStack', { env });
  new GlobalStringParameter(stack, 'Global', { parameterProps, replicaRegions: ['us-east-1'], ...props });
  return Template.fromStack(stack);
}

const REPLICA = 'Custom::GlobalStringParameterReplica';

describe('validation', () => {
  it('requires parameterName', () => {
    expect(() => synth({ parameterProps: { stringValue: 'my-value' } })).toThrow('parameterName must be specified');
  });

  it('requires stringValue', () => {
    expect(() => synth({ parameterProps: { parameterName: 'name', stringValue: '' } })).toThrow(
      'stringValue must be specified',
    );
  });

  it('requires at least one replica region', () => {
    expect(() => synth({ replicaRegions: [] })).toThrow('At least one region must be specified');
  });
});

describe('current region', () => {
  const message = 'The current region cannot be included in the replicaRegions list';
  const original = process.env.CDK_DEFAULT_REGION;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.CDK_DEFAULT_REGION;
    } else {
      process.env.CDK_DEFAULT_REGION = original;
    }
  });

  it('rejects the region of the stack', () => {
    delete process.env.CDK_DEFAULT_REGION;
    expect(() => synth({ replicaRegions: ['us-east-1', 'ca-central-1'] })).toThrow(message);
  });

  it('ignores the region of the CLI when the stack has its own', () => {
    process.env.CDK_DEFAULT_REGION = 'us-east-1';
    expect(() => synth()).not.toThrow();
  });

  it('uses the region of the CLI when the stack has none', () => {
    process.env.CDK_DEFAULT_REGION = 'us-east-1';
    const stack = new Stack(new App(), 'TestStack');
    expect(() => new GlobalStringParameter(stack, 'Global', { parameterProps, replicaRegions: ['us-east-1'] })).toThrow(
      message,
    );
  });

  it('accepts any region when the current one is unknown', () => {
    delete process.env.CDK_DEFAULT_REGION;
    const stack = new Stack(new App(), 'TestStack');
    expect(
      () => new GlobalStringParameter(stack, 'Global', { parameterProps, replicaRegions: ['us-east-1'] }),
    ).not.toThrow();
  });

  it('uses the region of an existing parameter', () => {
    const app = new App();
    const other = new Stack(app, 'Other', { env: { ...env, region: 'us-east-1' } });
    const existingStringParamObj = new StringParameter(other, 'Existing', parameterProps);
    const create = (region: string) =>
      new GlobalStringParameter(new Stack(app, `To-${region}`, { env }), 'Global', {
        existingStringParamObj,
        parameterProps,
        replicaRegions: [region],
      });
    expect(() => create('us-east-1')).toThrow(message);
    expect(() => create('ca-central-1')).not.toThrow();
  });
});

describe('replicas', () => {
  it('creates the parameter and one replica in each region', () => {
    const template = synth({ replicaRegions: ['us-east-1', 'us-west-2'] });
    template.hasResourceProperties('AWS::SSM::Parameter', { Name: '/my/parameter', Type: 'String', Value: 'my-value' });
    template.resourceCountIs('AWS::Lambda::Function', 1);
    template.resourceCountIs(REPLICA, 2);
    template.hasResourceProperties(REPLICA, { Region: 'us-east-1', Name: '/my/parameter', AdoptExisting: false });
    template.hasResourceProperties(REPLICA, { Region: 'us-west-2', Name: '/my/parameter', AdoptExisting: false });
  });

  it('passes all properties to the replica', () => {
    synth({
      parameterProps: {
        ...parameterProps,
        description: 'My description',
        tier: ParameterTier.STANDARD,
        dataType: ParameterDataType.TEXT,
        allowedPattern: '.*',
      },
      tags: [{ Key: 'team', Value: 'platform' }],
      adoptExistingReplicas: true,
    }).hasResourceProperties(REPLICA, {
      Region: 'us-east-1',
      Name: '/my/parameter',
      Value: 'my-value',
      Description: 'My description',
      Tier: 'Standard',
      DataType: 'text',
      AllowedPattern: '.*',
      Tags: [{ Key: 'team', Value: 'platform' }],
      AdoptExisting: true,
    });
  });

  it('deletes replicas by default, and can retain them', () => {
    synth().hasResource(REPLICA, { DeletionPolicy: 'Delete', UpdateReplacePolicy: 'Delete' });
    const retained = { DeletionPolicy: 'Retain', UpdateReplacePolicy: 'Retain' };
    synth({ removalPolicy: RemovalPolicy.RETAIN }).hasResource(REPLICA, retained);
  });

  it('does not create a parameter when an existing one is given', () => {
    const stack = new Stack(new App(), 'TestStack', { env });
    const existingStringParamObj = new StringParameter(new Stack(stack, 'Other'), 'Existing', parameterProps);
    const construct = new GlobalStringParameter(stack, 'Global', {
      existingStringParamObj,
      parameterProps,
      replicaRegions: ['us-east-1'],
    });
    expect(construct.stringParameter).toBe(existingStringParamObj);
    Template.fromStack(stack).resourceCountIs('AWS::SSM::Parameter', 0);
  });
});

describe('permissions', () => {
  const prefix = ['arn:', { Ref: 'AWS::Partition' }];
  const arn = (resource: string) => ({ 'Fn::Join': ['', [...prefix, `:ssm:us-east-1:111111111111:${resource}`]] });
  const statements = (template: Template) =>
    Object.values(template.findResources('AWS::IAM::Policy')).flatMap((p) => p.Properties.PolicyDocument.Statement);

  it.each([
    ['/my/parameter', 'parameter/my/parameter'],
    ['name', 'parameter/name'],
  ])('only allows writes to %s, and deletes of its own replicas', (parameterName, resource) => {
    expect(statements(synth({ parameterProps: { ...parameterProps, parameterName } }))).toEqual([
      { Action: ['ssm:PutParameter', 'ssm:AddTagsToResource'], Effect: 'Allow', Resource: arn(resource) },
      { Action: 'ssm:ListTagsForResource', Effect: 'Allow', Resource: arn('parameter/*') },
      {
        Action: 'ssm:DeleteParameter',
        Effect: 'Allow',
        Resource: arn('parameter/*'),
        Condition: { StringLike: { 'aws:ResourceTag/cdk-global-parameter:owner': '*' } },
      },
    ]);
  });

  it('allows both ARN forms when the name is only known during the deployment', () => {
    const name = { 'Fn::ImportValue': 'name' };
    const template = synth({
      parameterProps: { parameterName: Fn.importValue('name'), stringValue: 'my-value', simpleName: false },
    });
    expect(statements(template)[0].Resource).toEqual([
      { 'Fn::Join': ['', [...prefix, ':ssm:us-east-1:111111111111:parameter', name]] },
      { 'Fn::Join': ['', [...prefix, ':ssm:us-east-1:111111111111:parameter/', name]] },
    ]);
  });
});
