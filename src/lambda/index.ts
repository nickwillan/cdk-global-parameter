import { createHash } from 'node:crypto';
import {
  AddTagsToResourceCommand,
  DeleteParameterCommand,
  ListTagsForResourceCommand,
  type ParameterTier,
  PutParameterCommand,
  SSMClient,
  type Tag,
} from '@aws-sdk/client-ssm';

/** Marks the replicas of this construct. The policy in ../index.ts only allows deletes of parameters that have it. */
const OWNER_TAG = 'cdk-global-parameter:owner';
const ACCESS_DENIED_RETRIES = 6;
const RESPONSE_RETRIES = 3;
const RETRY_DELAY_MS = 5_000;

export interface ReplicaProperties {
  Region: string;
  Name: string;
  Value: string;
  Description?: string;
  Tier?: string;
  DataType?: string;
  AllowedPattern?: string;
  Tags?: Tag[];
  /** CloudFormation sends booleans as strings. */
  AdoptExisting: 'true' | 'false';
}

export interface ReplicaEvent {
  RequestType: 'Create' | 'Update' | 'Delete';
  ResponseURL: string;
  StackId: string;
  RequestId: string;
  LogicalResourceId: string;
  PhysicalResourceId?: string;
  ResourceProperties: ReplicaProperties;
}

/**
 * CloudFormation custom resource handler. It always reports the outcome to CloudFormation, so that a failure
 * fails the deployment. Never log the event: ResponseURL is a presigned URL.
 *
 * CloudFormation also sends a Delete to clean up after a failed or cancelled Create, and after an Update that returned
 * a new physical ID. The owner tag tells whether there is something to delete.
 */
export async function handler(event: ReplicaEvent): Promise<void> {
  const operation = event.RequestType === 'Delete' ? deleteReplica : putReplica;
  try {
    await retry(() => operation(event), ACCESS_DENIED_RETRIES, isAccessDenied);
  } catch (error) {
    const failure = describe(error);
    console.error(`${event.RequestType} failed:`, failure);
    // Keep the ID after a failed Update, or CloudFormation deletes the working replica as if it were replaced.
    return respond(event, event.PhysicalResourceId ?? `never-created-${event.RequestId}`, failure);
  }
  const physicalId = event.RequestType === 'Delete' ? event.PhysicalResourceId : replicaId(event);
  await respond(event, physicalId as string);
}

async function putReplica(event: ReplicaEvent): Promise<void> {
  const { Region, Tags = [], AdoptExisting, Name, Value, ...rest } = event.ResourceProperties;
  const ssm = new SSMClient({ region: Region });
  const parameter = {
    Name,
    Value,
    Type: 'String' as const,
    Description: rest.Description,
    Tier: rest.Tier as ParameterTier | undefined,
    DataType: rest.DataType,
    AllowedPattern: rest.AllowedPattern,
  };
  const owner = { Key: OWNER_TAG, Value: ownerId(event) };

  try {
    // SSM does not accept Tags together with Overwrite.
    await ssm.send(new PutParameterCommand({ ...parameter, Tags: [...Tags, owner] }));
    console.log(`Created ${Name} in ${Region}`);
    return;
  } catch (error) {
    if ((error as Error).name !== 'ParameterAlreadyExists') {
      throw error;
    }
  }

  if ((await readOwner(ssm, Name)) !== owner.Value) {
    if (AdoptExisting !== 'true') {
      throw new Error(
        `The parameter ${Name} already exists in ${Region} and does not belong to this replica. ` +
          'Delete it, use another name, or set adoptExistingReplicas to take it over.',
      );
    }
    await ssm.send(new AddTagsToResourceCommand({ ResourceType: 'Parameter', ResourceId: Name, Tags: [owner] }));
    console.log(`Adopted ${Name} in ${Region}`);
  }
  await ssm.send(new PutParameterCommand({ ...parameter, Overwrite: true }));
  console.log(`Updated ${Name} in ${Region}`);
}

async function deleteReplica(event: ReplicaEvent): Promise<void> {
  const { Region, Name, AdoptExisting } = event.ResourceProperties;
  // The rollback of an adoption looks the same as a real delete, and the parameter was there before it.
  if (AdoptExisting === 'true') {
    console.log(`Kept ${Name} in ${Region}, because adoptExistingReplicas is on`);
    return;
  }

  // Do not check the physical ID: CloudFormation makes one up when it cancels a Create, but the replica can exist.
  const ssm = new SSMClient({ region: Region });
  if ((await readOwner(ssm, Name)) !== ownerId(event)) {
    console.log(`Nothing to delete: ${Name} in ${Region} is gone or does not belong to this replica`);
    return;
  }
  await ssm.send(new DeleteParameterCommand({ Name }));
  console.log(`Deleted ${Name} in ${Region}`);
}

/** Returns the owner of a parameter, or undefined if it has none or does not exist. */
async function readOwner(ssm: SSMClient, name: string): Promise<string | undefined> {
  try {
    const { TagList } = await ssm.send(new ListTagsForResourceCommand({ ResourceType: 'Parameter', ResourceId: name }));
    return TagList?.find((tag) => tag.Key === OWNER_TAG)?.Value;
  } catch (error) {
    if ((error as Error).name === 'InvalidResourceId') {
      return undefined;
    }
    throw error;
  }
}

function replicaId(event: ReplicaEvent): string {
  return `${event.ResourceProperties.Name}-${event.ResourceProperties.Region}`;
}

/** Identifies one resource of one stack. Hashed, because the names can be longer than a tag value. */
function ownerId(event: ReplicaEvent): string {
  return createHash('sha256').update(`${event.StackId}/${event.LogicalResourceId}`).digest('hex');
}

async function retry(
  operation: () => Promise<void>,
  retries: number,
  isRetryable: (error: unknown) => boolean,
): Promise<void> {
  try {
    return await operation();
  } catch (error) {
    if (retries === 0 || !isRetryable(error)) {
      throw error;
    }
  }
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  return retry(operation, retries - 1, isRetryable);
}

/**
 * A role's permissions can take several seconds to take effect, so a denied request may succeed shortly after.
 * An explicit deny, for example from a service control policy, does not go away.
 */
function isAccessDenied(error: unknown): boolean {
  const { name, message } = error as Error;
  return name === 'AccessDeniedException' && !message.includes('explicit deny');
}

async function respond(event: ReplicaEvent, physicalId: string, failure?: string): Promise<void> {
  const body = JSON.stringify({
    Status: failure ? 'FAILED' : 'SUCCESS',
    Reason: failure,
    PhysicalResourceId: physicalId,
    StackId: event.StackId,
    RequestId: event.RequestId,
    LogicalResourceId: event.LogicalResourceId,
  });

  const upload = async () => {
    // The presigned URL is signed for an empty content type.
    const response = await fetch(event.ResponseURL, { method: 'PUT', headers: { 'content-type': '' }, body });
    if (!response.ok) {
      throw new Error(`CloudFormation response upload failed with HTTP ${response.status}`);
    }
  };
  await retry(upload, RESPONSE_RETRIES, () => true);
}

function describe(error: unknown): string {
  const { name, message } = error as Error;
  // CloudFormation limits the whole response to 4 KB.
  return (name === 'Error' ? message : `${name}: ${message}`).slice(0, 1000);
}
