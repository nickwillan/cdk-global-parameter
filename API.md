# API Reference <a name="API Reference" id="api-reference"></a>

## Constructs <a name="Constructs" id="Constructs"></a>

### GlobalStringParameter <a name="GlobalStringParameter" id="cdk-global-parameter.GlobalStringParameter"></a>

- *Implements:* constructs.IConstruct, constructs.IDependable

Creates an SSM String Parameter and replicates it to other regions.

#### Initializers <a name="Initializers" id="cdk-global-parameter.GlobalStringParameter.Initializer"></a>

```typescript
import { GlobalStringParameter } from 'cdk-global-parameter'

new GlobalStringParameter(scope: Construct, id: string, props: GlobalStringParameterProps)
```

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.Initializer.parameter.scope">scope</a></code> | <code>constructs.Construct</code> | *No description.* |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.Initializer.parameter.id">id</a></code> | <code>string</code> | *No description.* |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.Initializer.parameter.props">props</a></code> | <code><a href="#cdk-global-parameter.GlobalStringParameterProps">GlobalStringParameterProps</a></code> | *No description.* |

---

##### `scope`<sup>Required</sup> <a name="scope" id="cdk-global-parameter.GlobalStringParameter.Initializer.parameter.scope"></a>

- *Type:* constructs.Construct

---

##### `id`<sup>Required</sup> <a name="id" id="cdk-global-parameter.GlobalStringParameter.Initializer.parameter.id"></a>

- *Type:* string

---

##### `props`<sup>Required</sup> <a name="props" id="cdk-global-parameter.GlobalStringParameter.Initializer.parameter.props"></a>

- *Type:* <a href="#cdk-global-parameter.GlobalStringParameterProps">GlobalStringParameterProps</a>

---

#### Methods <a name="Methods" id="Methods"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.toString">toString</a></code> | Returns a string representation of this construct. |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.with">with</a></code> | Applies one or more mixins to this construct. |

---

##### `toString` <a name="toString" id="cdk-global-parameter.GlobalStringParameter.toString"></a>

```typescript
public toString(): string
```

Returns a string representation of this construct.

##### `with` <a name="with" id="cdk-global-parameter.GlobalStringParameter.with"></a>

```typescript
public with(mixins: ...IMixin[]): IConstruct
```

Applies one or more mixins to this construct.

Mixins are applied in order. The list of constructs is captured at the
start of the call, so constructs added by a mixin will not be visited.
Use multiple `with()` calls if subsequent mixins should apply to added
constructs.

###### `mixins`<sup>Required</sup> <a name="mixins" id="cdk-global-parameter.GlobalStringParameter.with.parameter.mixins"></a>

- *Type:* ...constructs.IMixin[]

The mixins to apply.

---

#### Static Functions <a name="Static Functions" id="Static Functions"></a>

| **Name** | **Description** |
| --- | --- |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.isConstruct">isConstruct</a></code> | Checks if `x` is a construct. |

---

##### `isConstruct` <a name="isConstruct" id="cdk-global-parameter.GlobalStringParameter.isConstruct"></a>

```typescript
import { GlobalStringParameter } from 'cdk-global-parameter'

GlobalStringParameter.isConstruct(x: any)
```

Checks if `x` is a construct.

Use this method instead of `instanceof` to properly detect `Construct`
instances, even when the construct library is symlinked.

Explanation: in JavaScript, multiple copies of the `constructs` library on
disk are seen as independent, completely different libraries. As a
consequence, the class `Construct` in each copy of the `constructs` library
is seen as a different class, and an instance of one class will not test as
`instanceof` the other class. `npm install` will not create installations
like this, but users may manually symlink construct libraries together or
use a monorepo tool: in those cases, multiple copies of the `constructs`
library can be accidentally installed, and `instanceof` will behave
unpredictably. It is safest to avoid using `instanceof`, and using
this type-testing method instead.

###### `x`<sup>Required</sup> <a name="x" id="cdk-global-parameter.GlobalStringParameter.isConstruct.parameter.x"></a>

- *Type:* any

Any object.

---

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.property.node">node</a></code> | <code>constructs.Node</code> | The tree node. |
| <code><a href="#cdk-global-parameter.GlobalStringParameter.property.stringParameter">stringParameter</a></code> | <code>aws-cdk-lib.aws_ssm.StringParameter</code> | The parameter in the primary region. |

---

##### `node`<sup>Required</sup> <a name="node" id="cdk-global-parameter.GlobalStringParameter.property.node"></a>

```typescript
public readonly node: Node;
```

- *Type:* constructs.Node

The tree node.

---

##### `stringParameter`<sup>Required</sup> <a name="stringParameter" id="cdk-global-parameter.GlobalStringParameter.property.stringParameter"></a>

```typescript
public readonly stringParameter: StringParameter;
```

- *Type:* aws-cdk-lib.aws_ssm.StringParameter

The parameter in the primary region.

---


## Structs <a name="Structs" id="Structs"></a>

### GlobalStringParameterProps <a name="GlobalStringParameterProps" id="cdk-global-parameter.GlobalStringParameterProps"></a>

Properties for the GlobalStringParameter construct.

#### Initializer <a name="Initializer" id="cdk-global-parameter.GlobalStringParameterProps.Initializer"></a>

```typescript
import { GlobalStringParameterProps } from 'cdk-global-parameter'

const globalStringParameterProps: GlobalStringParameterProps = { ... }
```

#### Properties <a name="Properties" id="Properties"></a>

| **Name** | **Type** | **Description** |
| --- | --- | --- |
| <code><a href="#cdk-global-parameter.GlobalStringParameterProps.property.parameterProps">parameterProps</a></code> | <code>aws-cdk-lib.aws_ssm.StringParameterProps</code> | The properties of the parameter. |
| <code><a href="#cdk-global-parameter.GlobalStringParameterProps.property.replicaRegions">replicaRegions</a></code> | <code>string[]</code> | The regions to replicate the parameter to. |
| <code><a href="#cdk-global-parameter.GlobalStringParameterProps.property.adoptExistingReplicas">adoptExistingReplicas</a></code> | <code>boolean</code> | Take over parameters that already exist in the replica regions, and overwrite their values. |
| <code><a href="#cdk-global-parameter.GlobalStringParameterProps.property.existingStringParamObj">existingStringParamObj</a></code> | <code>aws-cdk-lib.aws_ssm.StringParameter</code> | An existing String Parameter to use instead of creating one. |
| <code><a href="#cdk-global-parameter.GlobalStringParameterProps.property.removalPolicy">removalPolicy</a></code> | <code>aws-cdk-lib.RemovalPolicy</code> | What happens to a replica when it is removed from the stack, or the parameter is renamed. |
| <code><a href="#cdk-global-parameter.GlobalStringParameterProps.property.tags">tags</a></code> | <code>{[ key: string ]: string}[]</code> | Tags for the replicas, for example `[{ Key: 'team', Value: 'platform' }]`. |

---

##### `parameterProps`<sup>Required</sup> <a name="parameterProps" id="cdk-global-parameter.GlobalStringParameterProps.property.parameterProps"></a>

```typescript
public readonly parameterProps: StringParameterProps;
```

- *Type:* aws-cdk-lib.aws_ssm.StringParameterProps

The properties of the parameter.

`parameterName` and `stringValue` are required.

---

##### `replicaRegions`<sup>Required</sup> <a name="replicaRegions" id="cdk-global-parameter.GlobalStringParameterProps.property.replicaRegions"></a>

```typescript
public readonly replicaRegions: string[];
```

- *Type:* string[]

The regions to replicate the parameter to.

Must not include the region of the parameter itself.

---

##### `adoptExistingReplicas`<sup>Optional</sup> <a name="adoptExistingReplicas" id="cdk-global-parameter.GlobalStringParameterProps.property.adoptExistingReplicas"></a>

```typescript
public readonly adoptExistingReplicas: boolean;
```

- *Type:* boolean
- *Default:* false - the deployment fails if a parameter with the same name already exists

Take over parameters that already exist in the replica regions, and overwrite their values.

While this is on, replicas are not deleted. Turn it off after the deployment that takes them over.

---

##### `existingStringParamObj`<sup>Optional</sup> <a name="existingStringParamObj" id="cdk-global-parameter.GlobalStringParameterProps.property.existingStringParamObj"></a>

```typescript
public readonly existingStringParamObj: StringParameter;
```

- *Type:* aws-cdk-lib.aws_ssm.StringParameter
- *Default:* a new parameter is created from `parameterProps`

An existing String Parameter to use instead of creating one.

The replicas still use `parameterProps`.

---

##### `removalPolicy`<sup>Optional</sup> <a name="removalPolicy" id="cdk-global-parameter.GlobalStringParameterProps.property.removalPolicy"></a>

```typescript
public readonly removalPolicy: RemovalPolicy;
```

- *Type:* aws-cdk-lib.RemovalPolicy
- *Default:* RemovalPolicy.DESTROY

What happens to a replica when it is removed from the stack, or the parameter is renamed.

This does not affect the parameter in the primary region.

---

##### `tags`<sup>Optional</sup> <a name="tags" id="cdk-global-parameter.GlobalStringParameterProps.property.tags"></a>

```typescript
public readonly tags: {[ key: string ]: string}[];
```

- *Type:* {[ key: string ]: string}[]
- *Default:* no tags

Tags for the replicas, for example `[{ Key: 'team', Value: 'platform' }]`.

They are set when a replica is created. Later changes do not reach existing replicas.

---



