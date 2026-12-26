import { useEffect, useState, type ReactElement } from 'react';
import { Cloud, Languages, Layers, Palette } from 'lucide-react';
import type { ServiceDescriptor, UserSettings } from '@langai/contracts';
import { getUiStrings } from '../i18n/translations';
import { SegmentedTabs, type SegmentedTabItem } from './SegmentedTabs';
import { CloudAccountTab } from './settings/CloudAccountTab';
import { GeneralTab } from './settings/GeneralTab';
import { HotkeysTab } from './settings/HotkeysTab';
import { IntegrationsTab } from './settings/IntegrationsTab';
import { PlayerTab } from './settings/PlayerTab';
import { StyleTab } from './settings/StyleTab';

export interface SettingsPanelProps {
  settings: UserSettings;
  services?: readonly ServiceDescriptor[];
  syncSubTabInUrl?: boolean;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

type SettingsSubTab = 'general' | 'player' | 'appearance' | 'integrations';

function getInitialSubTabFromUrl(): SettingsSubTab {
  if (typeof window === 'undefined') return 'general';
  const subtab = new URLSearchParams(window.location.search).get('subtab');
  if (
    subtab === 'general' ||
    subtab === 'player' ||
    subtab === 'appearance' ||
    subtab === 'integrations'
  ) {
    return subtab;
  }
  return 'general';
}

export function SettingsPanel({
  settings,
  services = [],
  syncSubTabInUrl = false,
  onUpdateSettings
}: SettingsPanelProps): ReactElement {
  const [activeSubTab, setActiveSubTab] = useState<SettingsSubTab>(getInitialSubTabFromUrl);
  const t = getUiStrings(settings.uiLanguage);

  useEffect(() => {
    if (!syncSubTabInUrl || typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('subtab') !== activeSubTab) {
        url.searchParams.set('subtab', activeSubTab);
        window.history.replaceState(null, '', url.toString());
      }
    } catch {
      // Ignore restricted history APIs
    }
  }, [activeSubTab, syncSubTabInUrl]);

  const subTabs: SegmentedTabItem<SettingsSubTab>[] = [
    { id: 'general', label: t.subTabGeneral, icon: <Layers className="h-3.5 w-3.5 shrink-0" /> },
    { id: 'player', label: t.subTabPlayer, icon: <Languages className="h-3.5 w-3.5 shrink-0" /> },
    {
      id: 'appearance',
      label: t.subTabAppearance,
      icon: <Palette className="h-3.5 w-3.5 shrink-0" />
    },
    { id: 'integrations', label: t.subTabAiSync, icon: <Cloud className="h-3.5 w-3.5 shrink-0" /> }
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden text-xs">
      {/* Sticky Accessible 4-Tab Bar */}
      <SegmentedTabs
        items={subTabs}
        value={activeSubTab}
        onChange={setActiveSubTab}
        ariaLabel={t.settingsNavLabel}
        variant="subtle"
        className="grid shrink-0 grid-cols-4 gap-1 rounded-xl border p-1"
        tabClassName="h-8 rounded-lg px-2 text-[0.6875rem] leading-none"
      />

      {/* Active Tab Content */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
        {activeSubTab === 'general' && (
          <GeneralTab
            settings={settings}
            services={services}
            onUpdateSettings={onUpdateSettings}
          />
        )}
        {activeSubTab === 'player' && (
          <PlayerTab settings={settings} onUpdateSettings={onUpdateSettings} />
        )}
        {activeSubTab === 'appearance' && (
          <>
            <StyleTab settings={settings} onUpdateSettings={onUpdateSettings} />
            <HotkeysTab settings={settings} onUpdateSettings={onUpdateSettings} />
          </>
        )}
        {activeSubTab === 'integrations' && (
          <>
            <IntegrationsTab settings={settings} onUpdateSettings={onUpdateSettings} />
            <CloudAccountTab settings={settings} onUpdateSettings={onUpdateSettings} />
          </>
        )}
      </div>
    </div>
  );
}
