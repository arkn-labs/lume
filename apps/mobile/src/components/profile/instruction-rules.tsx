import { useState } from 'react';
import { View } from 'react-native';
import { activeInstructionChars, type Instruction, type InstructionList, type InstructionScope } from '@k5/contracts/agent-instructions';
import { PrimaryButton } from '@/components/primary-button';
import { QuietButton } from '@/components/portal/portal-kit';
import { InstructionForm, type FormResult } from '@/components/profile/instruction-form';
import { InstructionRow } from '@/components/profile/instruction-row';
import { EmptyState, SettingsSection, UsageBar } from '@/components/profile/lume-settings-parts';

const placeholders = [
  'Endereçamento: use "Excelentíssimo Senhor Doutor Juiz de Direito" nas petições iniciais.',
  'Parágrafos de no máximo seis linhas. Evite latinismos quando houver termo equivalente em português.',
];

const NEW = 'new';

/** Personalizar Lume → Regras de escrita: the office's rules and the person's own; a new rule is the person's. */
export function InstructionRules({ initial }: { initial: InstructionList }) {
  const [state, setState] = useState(initial);
  const [editing, setEditing] = useState<string | null>(null);
  const replace = (scope: InstructionScope, update: (rules: Instruction[]) => Instruction[]) =>
    setState(current => ({ ...current, [scope]: update(current[scope]) }));
  const others = (scope: InstructionScope, id?: string) => state[scope].filter(rule => rule.id !== id);
  const entries = [
    ...state.office.map(rule => ({ rule, scope: 'office' as const })),
    ...state.personal.map(rule => ({ rule, scope: 'personal' as const })),
  ];
  const characters = activeInstructionChars(entries.map(entry => entry.rule));

  const edited = (scope: InstructionScope, id: string) => (result: FormResult) => {
    setEditing(null);
    if (result === 'deleted') replace(scope, list => list.filter(item => item.id !== id));
    else if (result) replace(scope, list => list.map(item => item.id === id ? result : item));
  };
  const created = (result: FormResult) => {
    setEditing(null);
    if (result && result !== 'deleted') replace('personal', list => [...list, result]);
  };

  return (
    <SettingsSection title="Regras de escrita" description="Como o Lume escreve: tom, forma, vocabulário. As regras não mudam o cuidado com fontes e citações jurídicas."
      meter={<UsageBar label="Regras ativas" used={characters} limit={state.budget} />}>
      {entries.length === 0 && editing !== NEW ? (
        <EmptyState title="Nenhuma regra ainda" action={<PrimaryButton label="Criar a primeira regra" busyLabel="Criar a primeira regra" onPress={() => setEditing(NEW)} />}>
          Escreva uma vez como o escritório redige, como o tratamento ao juiz ou o tamanho dos parágrafos, e o Lume segue em toda conversa e em todo documento.
        </EmptyState>
      ) : null}
      <View style={{ gap: 12 }}>
        {entries.map(({ rule, scope }) => editing === rule.id
          ? <InstructionForm key={rule.id} scope={scope} rule={rule} others={others(scope, rule.id)} budget={state.budget} placeholder={placeholders[0]} onDone={edited(scope, rule.id)} />
          : <InstructionRow key={rule.id} scope={scope} rule={rule} others={others(scope, rule.id)} budget={state.budget} onEdit={() => setEditing(rule.id)}
              onSaved={next => replace(scope, list => list.map(item => item.id === next.id ? next : item))} />)}
        {editing === NEW ? <InstructionForm scope="personal" others={state.personal} budget={state.budget} placeholder={placeholders[1]} onDone={created} /> : null}
      </View>
      {entries.length > 0 && editing !== NEW ? <QuietButton label="Nova regra" onPress={() => setEditing(NEW)} /> : null}
    </SettingsSection>
  );
}
