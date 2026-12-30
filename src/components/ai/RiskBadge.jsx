const META = {
  low: { cls: 'done', icon: 'bi-shield-check', label: 'Low risk' },
  medium: { cls: 'accent', icon: 'bi-exclamation-circle', label: 'Medium risk' },
  high: { cls: 'overdue', icon: 'bi-exclamation-triangle-fill', label: 'High risk' },
  overdue: { cls: 'overdue', icon: 'bi-alarm', label: 'Overdue' },
};

/** Small badge for a model prediction. The reasons show as a tooltip. */
export function RiskBadge({ risk, prefix = '', showLow = false, className = '' }) {
  if (!risk || (risk.level === 'low' && !showLow)) return null;
  const meta = META[risk.level] || META.low;
  const tip = [`${meta.label} (${risk.probability}%)`, ...(risk.reasons || [])].join('\n• ').replace('\n• ', '\n');
  return (
    <span className={`tn-badge ${meta.cls} ${className}`} title={tip} data-risk={risk.level}>
      <i className={`bi ${meta.icon}`} aria-hidden="true" />
      {prefix}{meta.label}
      <span className="visually-hidden"> ({risk.probability}%{risk.reasons?.length ? `: ${risk.reasons.join('; ')}` : ''})</span>
    </span>
  );
}

export const RISK_LABEL = Object.fromEntries(Object.entries(META).map(([k, v]) => [k, v.label]));
