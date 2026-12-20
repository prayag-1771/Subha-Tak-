// What the web page needs to reach the health worker's view: its API, the sign-in, and the map key. Read from the
// SubahTakWard stack's outputs; the map key's value is read from Amazon Location (CloudFormation does not return it).
// The key is meant to sit in the page: it only fetches map tiles, and only from the site's own address.
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { INFRA, aws } from './lib.mjs'

export const WARD_OUTPUTS = path.join(INFRA, 'cdk-outputs-ward.json')

/** The SubahTakWard stack's outputs from its last deploy, or straight from CloudFormation; empty when it is not deployed. */
export function wardOutputs() {
  const file = existsSync(WARD_OUTPUTS) ? JSON.parse(readFileSync(WARD_OUTPUTS, 'utf8')).SubahTakWard : undefined
  if (file) return file
  const s = aws(['cloudformation', 'describe-stacks', '--stack-name', 'SubahTakWard'], { allowFail: true })
  return Object.fromEntries((s?.Stacks?.[0]?.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]))
}

/** The `ward` part of web/public/config.json, or undefined when the stack is not deployed. */
export function wardConfig() {
  const o = wardOutputs()
  if (!o.WardApiUrl) return undefined
  const key = o.MapKeyName ? aws(['location', 'describe-key', '--key-name', o.MapKeyName], { allowFail: true })?.Key : undefined
  return { apiUrl: o.WardApiUrl, region: o.Region, userPoolId: o.UserPoolId, clientId: o.UserPoolClientId, loginDomain: o.LoginDomain, mapKey: key }
}
