import HeadPopover from './HeadPopover';
import { HEADER_LAYOUTS, DEFAULT_HEADER_LAYOUT } from './headerLayout';
import { useT } from '../../i18n/LanguageContext';

// The agent view's header-layout picker (openspec agent-view-compact-header): one small ⊞
// button in the header's first row, a list of the six arrangements with a one-line
// description each, the current one marked. The choice is per browser (localStorage) and
// applies to every dock at once; "Classic" is today's stack and the default.
export default function HeaderLayoutPicker({ value, onChange }) {
  const { t } = useT();
  return (
    <HeadPopover
      className="head-picker"
      panelClassName="head-picker__panel"
      align="right"
      label="⊞"
      title={`${t('dashboard.headerLayout')}: ${t(`dashboard.headerLayoutName.${value}`)} — ${t('dashboard.headerLayoutHint')}`}
      data-head-picker={value}
    >
      <div className="head-picker__title">{t('dashboard.headerLayout')}</div>
      <div role="radiogroup" aria-label={t('dashboard.headerLayout')}>
        {HEADER_LAYOUTS.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={l === value}
            className={`head-picker__opt${l === value ? ' head-picker__opt--on' : ''}`}
            data-head-layout-option={l}
            onClick={() => onChange(l)}
          >
            <span className="head-picker__name">{t(`dashboard.headerLayoutName.${l}`)}{l === DEFAULT_HEADER_LAYOUT ? ` · ${t('dashboard.headerLayoutDefault')}` : ''}</span>
            <span className="head-picker__desc">{t(`dashboard.headerLayoutDesc.${l}`)}</span>
          </button>
        ))}
      </div>
    </HeadPopover>
  );
}
