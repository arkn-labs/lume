import { ConnectorError, type ConnectorOperation, type InstallationRef, type JudicialConnector, type SourceKind } from '../contracts';
import { createDjenConnector } from './djen';
import { createMniConnector } from './mni';
import { fixtureTransport, liveTransport, type Transport } from './transport';

export { createDjenConnector, normalizeCommunications, DJEN_PARSER_VERSION } from './djen';
export {
  createMniConnector, extractSoapEnvelope, minimizeConsultarProcessoEnvelope, normalizeConsultarProcesso, MNI_PARSER_VERSION,
} from './mni';
export { fixtureTransport, fixtureKey, liveTransport, isPrivateAddress, TransportBlockedError } from './transport';
export type { Transport, TransportResponse, TransportRequestInit } from './transport';

/**
 * Resolves the adapter for an installation. Only kinds with a real implementation are listed:
 * the plan is explicit that a tool is published once it exists, and that "no API found" must not
 * be dressed up as a working connector. MNI has a consult-only adapter (`consultarProcesso`,
 * cover and movements, no credential); having one does not enable any installation, which still
 * needs its permissions cleared and live transport switched on. CKAN and the jurisprudence APIs
 * have contracts in `contracts.ts` and no adapter here, because F6 depends on access Lume does
 * not yet hold.
 */
const factories: Partial<Record<SourceKind, (transport: Transport) => JudicialConnector>> = {
  djen: createDjenConnector,
  mni: createMniConnector,
};

/**
 * Test and development runs supply their own fixture map. Nothing else may substitute the
 * transport: an installation that has not been cleared for live egress simply has no way to
 * reach the network, whichever caller asks.
 */
let transportOverride: Transport | null = null;

// Not named `use*`: that prefix marks a React hook, and these are module-level switches.
export function setFixtureTransport(
  fixtures: Map<string, { contentType?: string; body: string; status?: number }>,
  onRequest?: () => Promise<void> | void,
): void {
  transportOverride = fixtureTransport(fixtures, onRequest);
}

export function resetTransport(): void {
  transportOverride = null;
}

export function currentTransport(): Transport {
  return transportOverride ?? liveTransport;
}

export function connectorFor(installation: InstallationRef, transport?: Transport): JudicialConnector {
  const factory = factories[installation.kind];
  if (!factory) {
    throw new ConnectorError('unsupported', `Ainda não há conector implementado para fontes do tipo ${installation.kind}.`);
  }
  return factory(transport ?? currentTransport());
}

export function hasConnectorFor(kind: SourceKind): boolean {
  return Boolean(factories[kind]);
}

/**
 * Whether this installation's connector declares an operation as supported. Callers that choose
 * between collection paths ask this instead of comparing `kind` strings, so a second adapter that
 * looks proceedings up needs no change outside its own file.
 */
export function connectorSupports(installation: InstallationRef, operation: ConnectorOperation): boolean {
  if (!hasConnectorFor(installation.kind)) return false;
  return connectorFor(installation).describeCapabilities(installation).operations
    .some((entry) => entry.operation === operation && entry.supported);
}

/** An installation whose links are followed by looking the proceeding up: cover and movements. */
export function tracksCaseMovements(installation: InstallationRef): boolean {
  return installation.purpose === 'case_tracking' && connectorSupports(installation, 'lookupCase');
}

export const implementedConnectorKinds = Object.keys(factories) as SourceKind[];
