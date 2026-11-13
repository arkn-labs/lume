import type { CollaborationOverview, CollaborationPerson } from '@k5/contracts/office/display';

/** A person of the case as the screen lists them: the owner first, then the associates. */
export type CasePersonRow = CollaborationPerson & { owner: boolean; role: string };

type People = Pick<CollaborationOverview, 'owner' | 'participants'>;

export function casePersonRows({ owner, participants }: People): CasePersonRow[] {
  return [
    ...(owner ? [{ ...owner, owner: true, role: 'responsável' }] : []),
    ...participants.filter(person => person.id !== owner?.id).map(person => ({ ...person, owner: false, role: 'associado(a)' })),
  ];
}

/** The person's associates who are not on the case yet. */
export const caseCandidates = ({ associates, participants }: Pick<CollaborationOverview, 'associates' | 'participants'>) =>
  associates.filter(person => !participants.some(item => item.id === person.id));
