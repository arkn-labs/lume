import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { driveTabs, type DriveTab } from '@k5/contracts/drive';
import { driveTabLabels } from '@k5/contracts/drive-labels';
import { Choices } from '@/components/choice-field';
import { CasesList } from '@/components/cofre/cases-list';
import { DriveList } from '@/components/cofre/drive-list';
import { useColors } from '@/lib/theme';

const tabOptions = driveTabs.map(tab => ({ value: tab, label: driveTabLabels[tab] }));

/**
 * The Cofre with the web's tabs: the Cofre itself (cases and folders, then files), Casos with its search, what was
 * shared with the person and what changed last.
 */
export default function CofreTab() {
  const colors = useColors();
  const [tab, setTab] = useState<DriveTab>('meu-drive');
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 12, gap: 8 }}>
      {/* Four tabs do not fit a narrow phone, so the row scrolls sideways. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16 }}>
        <Choices label="Abas do Cofre" value={tab} options={tabOptions} onChange={setTab} />
      </ScrollView>
      {/* Each tab keeps its own list, so the key starts a fresh one on a change of tab. */}
      {tab === 'casos' ? <CasesList /> : <DriveList key={tab} tab={tab} />}
    </View>
  );
}
