import { useState } from 'react';
import { Card } from '../common/Card';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { authService } from '../../services/authService';
import { formatDateTime } from '../../utils/helpers';

/** Profile → Privacy: opt-in consent to use one's finished project records to train the prediction models. */
export function TrainingConsentCard() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const on = Boolean(user.trainingConsent);

  const toggle = async () => {
    setSaving(true);
    try {
      const updated = await authService.setTrainingConsent(user.id, !on);
      updateUser(updated);
      toast.success(updated.trainingConsent ? 'Thank you – your records may now be used for training.' : 'Consent withdrawn. Your records will be left out of future training.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Model training" subtitle="Optional – it has no effect on your marks">
      <p className="small">
        TaskNest&rsquo;s prediction models (delay risk, project risk, suggested members) improve when they learn from finished projects.
        If you agree, your finished project records may be used to retrain them: numbers only, such as days planned and days taken, never your name or email.
      </p>
      <p className="small tn-muted">
        A project is used only if every member of its team agrees. You can withdraw at any time; your records are then left out of every training run after that.
      </p>
      <div className="form-check form-switch">
        <input className="form-check-input" type="checkbox" role="switch" id="training-consent" checked={on} disabled={saving} onChange={toggle} />
        <label className="form-check-label fw-semibold" htmlFor="training-consent">I agree that my finished project records may be used to train the models</label>
      </div>
      {user.trainingConsentAt && <div className="small-xs tn-faint mt-2">{on ? 'Agreed' : 'Withdrawn'} {formatDateTime(user.trainingConsentAt)}</div>}
    </Card>
  );
}
