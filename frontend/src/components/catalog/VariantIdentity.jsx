import { useTranslation } from 'react-i18next';
import { truncateLabel } from '../../utils/truncateLabel';

export default function VariantIdentity({ name, sku, detail, compact = false }) {
  const { t } = useTranslation();
  const fullName = String(name || '').trim() || t('common.product');
  const shortName = truncateLabel(fullName);
  return (
    <div className="min-w-0">
      <p className={`truncate font-semibold text-on-surface ${compact ? 'text-sm' : ''}`} title={fullName}>
        {shortName}
      </p>
      <p className="truncate font-mono text-xs text-on-surface-variant">
        {sku || '—'}
        {detail ? ` · ${detail}` : ''}
      </p>
    </div>
  );
}
