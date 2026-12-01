import { Tabs } from '@cloudflare/kumo';
import { ALL_LANGUAGES, LANGS, MACHINE_LANGUAGES } from '../../src/langs.js';

// English, Hindi and Telugu are tabs: Gawah's own words exist for them as fixed text. Every other language
// Gemini can speak sits in the list below, grouped and labelled, because its wording is machine-translated.
const machine = Object.entries(MACHINE_LANGUAGES).sort((a, b) => a[1].name.localeCompare(b[1].name));

/**
 * @param value    a language id
 * @param onChange (id) => void
 * @param t        label lookup (needs `moreLangs`, `fixedLangs`, `machineLangs`)
 */
export function LanguagePicker({ value, onChange, t, size, id }) {
  const isFixed = LANGS.includes(value);
  const tabs = [...LANGS.map((l) => ({ value: l, label: ALL_LANGUAGES[l].native })), ...(isFixed ? [] : [{ value, label: ALL_LANGUAGES[value]?.native ?? value }])];
  return (
    <div className="flex flex-col gap-2">
      <Tabs variant="segmented" size={size} value={value} onValueChange={onChange} tabs={tabs} />
      <label className="flex items-center gap-2 text-xs text-kumo-subtle" htmlFor={id ?? 'more-langs'}>
        <span className="shrink-0">{t('moreLangs')}</span>
        <select
          id={id ?? 'more-langs'}
          className="min-w-0 flex-1 rounded-lg border border-kumo-line bg-kumo-base px-2 py-1.5 text-sm text-kumo-default"
          value={isFixed ? '' : value}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        >
          <option value="">{t('machineLangs', { n: machine.length })}</option>
          {machine.map(([k, l]) => (
            <option key={k} value={k} lang={k}>{l.native === l.name ? l.name : `${l.native} · ${l.name}`}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
