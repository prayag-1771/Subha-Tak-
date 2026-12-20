import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import { aws_iot as iot } from 'aws-cdk-lib'
import { boxPolicy } from '../../core/src/box.ts'

/**
 * Boxes that talk to AWS IoT Core by themselves over Wi-Fi (firmware/subah_tak_wifi), with no laptop bridge.
 * Only what all boxes share lives here: their thing type, a group to send jobs to every box at once, and one
 * least-privilege policy. scripts/provision-box.mjs then makes each box's own thing and certificate.
 *
 * The policy is the same for every box but lets each reach only its own topics: through policy variables a
 * certificate connects only as the thing it is attached to, and publishes and hears only that thing's room
 * (its `room` attribute), shadow and jobs. Nothing here costs anything at rest.
 */
export class SubahTakBoxStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props)

    const type = new iot.CfnThingType(this, 'BoxType', {
      thingTypeName: 'SubahTakBox',
      thingTypeProperties: { thingTypeDescription: 'A Subah Tak room box: Arduino Mega with an ESP8266 on Wi-Fi', searchableAttributes: ['room'] },
    })
    const group = new iot.CfnThingGroup(this, 'Boxes', {
      thingGroupName: 'subahtak-boxes',
      thingGroupProperties: { thingGroupDescription: 'Every Subah Tak box on Wi-Fi, for jobs sent to all of them' },
    })
    const policy = new iot.CfnPolicy(this, 'BoxPolicy', {
      policyName: 'subahtak-box',
      policyDocument: boxPolicy(`arn:aws:iot:${this.region}:${this.account}`),
    })

    const out = (key: string, value: string) => new cdk.CfnOutput(this, key, { value })
    out('PolicyName', policy.ref)
    out('ThingTypeName', type.ref)
    out('ThingGroupName', group.ref)
    out('ThingGroupArn', group.attrArn)
  }
}
