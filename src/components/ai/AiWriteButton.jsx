import { useState } from 'react';
import { aiService } from '../../services/aiService';
import { useAi } from '../../context/AiContext';
import { useToast } from '../../hooks/useToast';

/**
 * "Draft with AI" (writing help, Claude). Asks the server for a draft and hands it to `onDraft`;
 * the person edits it before saving. Hidden unless writing help is set up on the server.
 */
export function AiWriteButton({ request, onDraft, label = 'Draft with AI', disabled = false, className = 'btn btn-light btn-sm' }) {
  const { writingEnabled } = useAi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!writingEnabled) return null;

  const run = async () => {
    setBusy(true);
    try {
      const res = await aiService.write(request());
      onDraft(res.text);
      toast.info(`AI draft added – check and edit it before saving.${res.truncated ? ' It was cut short.' : ''} ${res.remainingToday} left today.`);
    } catch (err) {
      toast.error(err.message || 'The AI draft failed. Try again later.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" className={className} onClick={run} disabled={disabled || busy} data-testid="ai-write">
      {busy ? <span className="spinner-border spinner-border-sm" aria-hidden="true" /> : <i className="bi bi-stars" aria-hidden="true" />} {busy ? 'Writing…' : label}
    </button>
  );
}
