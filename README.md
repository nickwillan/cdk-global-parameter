# CDK Global Parameter

[![npm version](https://img.shields.io/npm/v/cdk-global-parameter?logo=npm)](https://www.npmjs.com/package/cdk-global-parameter)
[![npm downloads](https://img.shields.io/npm/dm/cdk-global-parameter)](https://www.npmjs.com/package/cdk-global-parameter)
[![release](https://github.com/nickwillan/cdk-global-parameter/actions/workflows/release.yml/badge.svg)](https://github.com/nickwillan/cdk-global-parameter/actions/workflows/release.yml)
[![Construct Hub](https://constructs.dev/badge?package=cdk-global-parameter)](https://constructs.dev/packages/cdk-global-parameter)
[![License: Apache-2.0](https://img.shields.io/npm/l/cdk-global-parameter)](LICENSE)

`cdk-global-parameter` is an AWS CDK construct that creates a Systems Manager String Parameter and replicates it to other AWS regions.

## Table of Contents

- [CDK Global Parameter](#cdk-global-parameter)
  - [Table of Contents](#table-of-contents)
  - [Installation](#installation)
  - [Usage](#usage)
  - [Configuration Options](#configuration-options)
  - [Construct Details](#construct-details)
  - [Upgrade from version 3](#upgrade-from-version-3)
  - [FAQs](#faqs)
  - [Contributing](#contributing)

## Installation

```bash
npm install cdk-global-parameter
```

The package requires `aws-cdk-lib` 2.279.0 or later and `constructs` 10.5.0 or later, which your CDK app already provides.

## Usage

This example creates a parameter in the region of the stack, and a replica in three other regions:

```typescript
import { GlobalStringParameter } from 'cdk-global-parameter';

const globalParameter = new GlobalStringParameter(this, 'MyGlobalParameter', {
  parameterProps: {
    parameterName: '/my/global/parameter',
    stringValue: 'my-value',
    description: 'A global parameter example',
  },
  tags: [{ Key: 'key1', Value: 'value1' }],
  replicaRegions: ['us-east-1', 'us-west-2', 'ca-central-1'],
});
```

Use `globalParameter.stringParameter` to refer to the parameter in the region of the stack.

Don't use this construct for secrets. String Parameters aren't encrypted, and their values are visible in the CloudFormation template.

## Configuration Options

- `parameterProps`: [StringParameterProps](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_ssm.StringParameterProps.html) - The properties of the parameter. `parameterName` and `stringValue` are required.
- `replicaRegions`: `string[]` - The regions to replicate the parameter to. The region of the parameter itself can't be in the list.
- `tags`: `{ [key: string]: string }[]` (optional) - Tags for the replicas, as `Key` and `Value` pairs. They're set when a replica is created. Later changes don't reach existing replicas.
- `removalPolicy`: `RemovalPolicy` (optional) - What happens to a replica when it's removed from the stack, or when you rename the parameter. The default is `DESTROY`. Use `RETAIN` to keep the replicas. It doesn't affect the parameter in the primary region.
- `adoptExistingReplicas`: `boolean` (optional) - Take over parameters that already exist in the replica regions, and overwrite their values. While it's on, replicas aren't deleted. The default is `false`.
- `existingStringParamObj`: `StringParameter` (optional) - An existing parameter to use instead of creating one. The replicas still use `parameterProps`.

## Construct Details

Each replica is a custom resource, backed by a Lambda function that calls Systems Manager in the replica's region. If a call fails, the deployment fails and rolls back.

The function tags each replica with `cdk-global-parameter:owner`. It only updates and deletes replicas that have its own tag, so don't remove it.

For the replica regions, the function's role can:

- Write to and tag the named parameter.
- Read the tags of any parameter.
- Delete parameters that have the `cdk-global-parameter:owner` tag. When you rename a parameter, CloudFormation deletes the old replica after it has updated the role, so this permission can't be limited to the new name.

## Upgrade from version 3

Version 3 can delete parameters by mistake. If a deployment fails because the parameter already exists in a replica region, or because an update of a replica is rejected, the rollback deletes that parameter. Version 4 fixes this with its own Lambda function.

**Don't upgrade in a single deployment.** Version 4 doesn't take over the replicas of version 3 on its own, so the deployment fails and rolls back. To upgrade without losing the replicas:

1. Stay on version 3. Tell CloudFormation to keep the replicas when they leave the stack, and deploy:

   ```typescript
   import { CustomResource, RemovalPolicy } from 'aws-cdk-lib';

   for (const child of globalParameter.node.findAll()) {
     if (child instanceof CustomResource) {
       child.applyRemovalPolicy(RemovalPolicy.RETAIN);
     }
   }
   ```

2. Upgrade to version 4, and update `aws-cdk-lib` to 2.279.0 or later and `constructs` to 10.5.0 or later. Remove the code from step 1, set `adoptExistingReplicas: true`, and deploy. Don't change parameter values in this deployment: if it rolls back, replicas that were already taken over keep the new value.
3. Remove `adoptExistingReplicas` and deploy again. From now on, replicas are deleted together with the stack.

Version 4 compares `replicaRegions` with the region of the stack, or of `existingStringParamObj`, and not only with the `CDK_DEFAULT_REGION` environment variable. It fails if that region is in the list.

## FAQs

1. **Can I update the parameter value after creation?**

   Yes. Change `stringValue` in `parameterProps` and deploy your stack again.

2. **What happens if a parameter with the same name already exists in a replica region?**

   The deployment fails and leaves the existing parameter as it is. Delete that parameter, use another name, or set `adoptExistingReplicas` to take it over.

3. **Can I delete the parameter?**

   Yes. When you destroy the stack, or remove a region from `replicaRegions`, the replicas are deleted. To keep them, set `removalPolicy` to `RETAIN`.

## Contributing

I :heart: contributions!

Please refer to the [Contributing Guide](CONTRIBUTING.md)
