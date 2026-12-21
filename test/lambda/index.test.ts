import {
  AddTagsToResourceCommand,
  DeleteParameterCommand,
  ListTagsForResourceCommand,
  PutParameterCommand,
  SSMClient,
} from '@aws-sdk/client-ssm';
import { mockClient } from 'aws-sdk-client-mock';
import { handler, type ReplicaEvent, type ReplicaProperties } from '../../src/lambda/index';

const RESPONSE_URL = 'https://cloudformation.example.com/presigned';
const ID = '/my/name-us-west-2';
const PROPERTIES: ReplicaProperties = {
  Region: 'us-west-2',
  Name: '/my/name',
  Value: 'value',
  AdoptExisting: 'false',
};

const ssm = mockClient(SSMClient);
let fetchMock: jest.SpyInstance;
let logs: jest.SpyInstance[];
let ourTag: { Key?: string; Value?: string };

beforeEach(async () => {
  fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response());
  logs = [jest.spyOn(console, 'log').mockImplementation(), jest.spyOn(console, 'error').mockImplementation()];
  // Run retry delays immediately.
  jest.spyOn(globalThis, 'setTimeout').mockImplementation(((callback: () => void) => {
    setImmediate(callback);
  }) as any);

  // Create a replica to learn the owner tag of this resource.
  ssm.reset();
  await handler(event('Create'));
  ourTag = puts()[0].Tags?.[0] ?? {};
  ssm.reset();
  fetchMock.mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

function event(RequestType: ReplicaEvent['RequestType'], overrides: Partial<ReplicaEvent> = {}): ReplicaEvent {
  return {
    RequestType,
    ResponseURL: RESPONSE_URL,
    StackId: 'arn:aws:cloudformation:us-east-1:111111111111:stack/name/id',
    RequestId: 'request-id',
    LogicalResourceId: 'logical-id',
    PhysicalResourceId: RequestType === 'Create' ? undefined : ID,
    ResourceProperties: PROPERTIES,
    ...overrides,
  };
}

function puts() {
  return ssm.commandCalls(PutParameterCommand).map((call) => call.args[0].input);
}

function deletes() {
  return ssm.commandCalls(DeleteParameterCommand).map((call) => call.args[0].input);
}

function sentResponse(): any {
  return JSON.parse(fetchMock.mock.lastCall[1].body);
}

function awsError(name: string, message = 'message'): Error {
  return Object.assign(new Error(message), { name });
}

/** The parameter exists, so SSM only accepts a Put with Overwrite. */
function parameterExists(tags: { Key?: string; Value?: string }[]) {
  ssm.on(PutParameterCommand).rejects(awsError('ParameterAlreadyExists'));
  ssm.on(PutParameterCommand, { Overwrite: true }).resolves({});
  ssm.on(ListTagsForResourceCommand).resolves({ TagList: tags as any });
}

describe('Create', () => {
  it('creates the replica with its tags and reports a real ID', async () => {
    const Tags = [{ Key: 'team', Value: 'platform' }];
    const properties = { Description: 'text', Tier: 'Standard', DataType: 'text', AllowedPattern: '.*' };
    await handler(event('Create', { ResourceProperties: { ...PROPERTIES, ...properties, Tags } }));

    expect(puts()).toEqual([
      { Name: '/my/name', Value: 'value', Type: 'String', ...properties, Tags: [...Tags, ourTag] },
    ]);
    expect(ourTag).toEqual({ Key: 'cdk-global-parameter:owner', Value: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(sentResponse()).toEqual({
      Status: 'SUCCESS',
      PhysicalResourceId: ID,
      StackId: event('Create').StackId,
      RequestId: 'request-id',
      LogicalResourceId: 'logical-id',
    });
  });

  it.each([
    ['no owner', []],
    ['another owner', [{ Key: 'cdk-global-parameter:owner', Value: 'other' }]],
  ])('fails when the parameter exists and has %s, and the rollback does not delete it', async (_, tags) => {
    parameterExists(tags);
    await handler(event('Create'));

    const { Status, Reason, PhysicalResourceId } = sentResponse();
    expect(Status).toBe('FAILED');
    expect(Reason).toMatch(/^The parameter \/my\/name already exists in us-west-2/);
    expect(puts()).toHaveLength(1);

    // CloudFormation cleans up after a failed Create.
    await handler(event('Delete', { PhysicalResourceId }));
    expect(sentResponse().Status).toBe('SUCCESS');
    expect(deletes()).toHaveLength(0);
  });

  it('succeeds when CloudFormation delivers the same request twice', async () => {
    parameterExists([ourTag]);
    await handler(event('Create'));
    expect(sentResponse()).toMatchObject({ Status: 'SUCCESS', PhysicalResourceId: ID });
  });

  it('takes over an existing parameter when that is allowed', async () => {
    parameterExists([]);
    await handler(event('Create', { ResourceProperties: { ...PROPERTIES, AdoptExisting: 'true' } }));

    expect(ssm.commandCalls(AddTagsToResourceCommand)[0].args[0].input).toEqual({
      ResourceType: 'Parameter',
      ResourceId: '/my/name',
      Tags: [ourTag],
    });
    expect(puts()[1]).toMatchObject({ Value: 'value', Overwrite: true });
    expect(sentResponse()).toMatchObject({ Status: 'SUCCESS', PhysicalResourceId: ID });
  });
});

describe('Update', () => {
  it('overwrites its own replica without sending tags', async () => {
    parameterExists([ourTag]);
    await handler(event('Update', { ResourceProperties: { ...PROPERTIES, Value: 'new', Tags: [] } }));

    expect(puts()[1]).toEqual({ Name: '/my/name', Value: 'new', Type: 'String', Overwrite: true });
    expect(ssm.commandCalls(AddTagsToResourceCommand)).toHaveLength(0);
    expect(sentResponse()).toMatchObject({ Status: 'SUCCESS', PhysicalResourceId: ID });
  });

  it('keeps the ID when it fails, so that CloudFormation does not delete the replica', async () => {
    parameterExists([ourTag]);
    ssm.on(PutParameterCommand, { Overwrite: true }).rejects(awsError('ParameterPatternMismatchException', 'no match'));
    await handler(event('Update'));
    expect(sentResponse()).toMatchObject({
      Status: 'FAILED',
      Reason: 'ParameterPatternMismatchException: no match',
      PhysicalResourceId: ID,
    });
  });

  it('returns a new ID for a new name, and then deletes the old replica', async () => {
    await handler(event('Update', { ResourceProperties: { ...PROPERTIES, Name: '/new/name' } }));
    expect(sentResponse()).toMatchObject({ Status: 'SUCCESS', PhysicalResourceId: '/new/name-us-west-2' });

    // CloudFormation sends the old ID with the old properties.
    ssm.on(ListTagsForResourceCommand).resolves({ TagList: [ourTag as any] });
    await handler(event('Delete'));
    expect(deletes()).toEqual([{ Name: '/my/name' }]);
  });
});

describe('Delete', () => {
  it('deletes its own replica', async () => {
    ssm.on(ListTagsForResourceCommand).resolves({ TagList: [ourTag as any] });
    await handler(event('Delete'));
    expect(deletes()).toEqual([{ Name: '/my/name' }]);
    expect(sentResponse()).toMatchObject({ Status: 'SUCCESS', PhysicalResourceId: ID });
  });

  it('deletes its own replica when CloudFormation cancelled the Create and made up an ID', async () => {
    ssm.on(ListTagsForResourceCommand).resolves({ TagList: [ourTag as any] });
    await handler(event('Delete', { PhysicalResourceId: 'stack-Replica-LW4UJ4G4H7F0' }));
    expect(deletes()).toEqual([{ Name: '/my/name' }]);
    expect(sentResponse()).toMatchObject({ Status: 'SUCCESS', PhysicalResourceId: 'stack-Replica-LW4UJ4G4H7F0' });
  });

  it.each([
    ['belongs to another resource', { TagList: [{ Key: 'cdk-global-parameter:owner', Value: 'other' }] }],
    ['has no tags', {}],
  ])('leaves a parameter alone that %s', async (_, tags) => {
    ssm.on(ListTagsForResourceCommand).resolves(tags);
    await handler(event('Delete'));
    expect(deletes()).toHaveLength(0);
    expect(sentResponse().Status).toBe('SUCCESS');
  });

  it('succeeds when the replica is already gone', async () => {
    ssm.on(ListTagsForResourceCommand).rejects(awsError('InvalidResourceId'));
    await handler(event('Delete'));
    expect(deletes()).toHaveLength(0);
    expect(sentResponse().Status).toBe('SUCCESS');
  });

  it('keeps the replica while adoption is on', async () => {
    ssm.on(ListTagsForResourceCommand).resolves({ TagList: [ourTag as any] });
    await handler(event('Delete', { ResourceProperties: { ...PROPERTIES, AdoptExisting: 'true' } }));
    expect(deletes()).toHaveLength(0);
    expect(sentResponse().Status).toBe('SUCCESS');
  });

  it('reports a failure to read the tags', async () => {
    ssm.on(ListTagsForResourceCommand).rejects(awsError('InternalServerError'));
    await handler(event('Delete'));
    expect(sentResponse()).toMatchObject({ Status: 'FAILED', PhysicalResourceId: ID });
  });
});

describe('retries', () => {
  it('waits for new permissions to take effect', async () => {
    ssm.on(PutParameterCommand).rejectsOnce(awsError('AccessDeniedException')).resolves({});
    await handler(event('Create'));
    expect(sentResponse().Status).toBe('SUCCESS');
  });

  it('gives up when access stays denied', async () => {
    ssm.on(PutParameterCommand).rejects(awsError('AccessDeniedException'));
    await handler(event('Create'));
    expect(puts()).toHaveLength(7);
    expect(sentResponse()).toMatchObject({ Status: 'FAILED', PhysicalResourceId: 'never-created-request-id' });
  });

  it('does not wait after an explicit deny', async () => {
    ssm.on(PutParameterCommand).rejects(awsError('AccessDeniedException', 'with an explicit deny in a policy'));
    await handler(event('Create'));
    expect(puts()).toHaveLength(1);
    expect(sentResponse().Status).toBe('FAILED');
  });

  it('sends the response again when the upload fails', async () => {
    fetchMock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
    await handler(event('Create'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it('never logs the presigned URL or the value', async () => {
  ssm.on(PutParameterCommand).rejectsOnce(awsError('InternalServerError')).resolves({});
  await handler(event('Create'));
  await handler(event('Create'));
  const output = JSON.stringify(logs.flatMap((log) => log.mock.calls));
  expect(output).not.toContain(RESPONSE_URL);
  expect(output).not.toContain('"value"');
});
