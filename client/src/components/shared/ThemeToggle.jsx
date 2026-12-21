import { useTheme } from '../../context/ThemeContext';
import { useT } from '../../i18n/LanguageContext';

// One-tap light / dark switch in the header (openspec theme-toggle): shows the
// theme you would switch TO (moon in light mode, sun in dark mode), same quiet
// round-button look as the mode gear beside it.
export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useT();
  const dark = theme === 'dark';
  const label = dark ? t('theme.toLight') : t('theme.toDark');
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      aria-pressed={dark}
      data-theme-toggle={theme}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
    </button>
  );
}
