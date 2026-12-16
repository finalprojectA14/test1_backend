import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Field } from '../../components/common/Field';
import { EmptyState } from '../../components/common/EmptyState';
import { Segmented } from '../../components/common/Tabs';
import { Avatar } from '../../components/common/Avatar';
import { ConfirmDialog } from '../../components/common/Modal';
import { SUGGESTION_VISIBILITY } from '../../utils/constants';
import { canAcknowledgeSuggestion } from '../../utils/permissions';
import { timeAgo, formatDateTime } from '../../utils/helpers';

const DESCRIPTIONS = {
  panel: 'Send suggestions to a team after looking at its progress – to the whole team, or privately to the leader or one member.',
  leader: 'Suggestions from your review panel – for the whole team and private ones sent to you.',
  student: 'Suggestions from the review panel for your team, and private ones sent to you.',
  faculty: 'Team-wide suggestions the review panel has sent to the teams you guide.',
  coordinator: 'Team-wide suggestions sent by review panels.',
};

/** Panel Suggestions (/:role/suggestions). Panel members write them; everyone else reads what they are allowed to see. */
export default function Suggestions() {
  const { user } = useAuth();
  const { usersById, teamsById, projectsById, actions } = useData();
  const { projects, suggestions } = useScope();
  const base = useRoleBase();
  const [params] = useSearchParams();
  const [filter, setFilter] = useState('Open');
  const [projectId, setProjectId] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [ack] = useAsyncAction(actions.acknowledgeSuggestion, (s) => (s.acknowledged ? 'Marked as addressed' : 'Marked as open'));
  const [remove, removing] = useAsyncAction(actions.deleteSuggestion, 'Suggestion deleted');
  const isPanel = user.role === 'panel';

  const list = useMemo(() => suggestions
    .filter((s) => (filter === 'All' || (filter === 'Open' ? !s.acknowledged : s.acknowledged)) && (!projectId || s.projectId === projectId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [suggestions, filter, projectId]);

  const recipientLabel = (s) => {
    if (s.visibility === 'team') return teamsById[s.teamId]?.name;
    const r = usersById[s.recipientId];
    if (r?.id === user.id) return 'you';
    return r?.name;
  };

  return (
    <>
      <PageHeader title={isPanel ? 'My Suggestions' : 'Panel Suggestions'} description={DESCRIPTIONS[user.role]} />
      <div className="row g-4">
        {isPanel && (
          <div className="col-xl-5 order-xl-2">
            <SuggestionForm projects={projects} initialProject={params.get('project') || ''} />
          </div>
        )}
        <div className={isPanel ? 'col-xl-7' : 'col-12'}>
          <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
            <Segmented label="Filter suggestions" value={filter} onChange={setFilter} options={[
              { value: 'Open', label: 'Open', count: suggestions.filter((s) => !s.acknowledged).length },
              { value: 'Addressed', label: 'Addressed', count: suggestions.filter((s) => s.acknowledged).length },
              { value: 'All', label: 'All', count: suggestions.length },
            ]} />
            {projects.length > 1 && (
              <select className="form-select form-select-sm ms-md-auto" style={{ maxWidth: 260 }} aria-label="Filter by project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">All projects</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            )}
          </div>
          {list.length ? list.map((s) => {
            const author = usersById[s.authorId];
            const vis = SUGGESTION_VISIBILITY[s.visibility];
            const team = teamsById[s.teamId];
            const canAck = canAcknowledgeSuggestion(user, s, team);
            return (
              <article key={s.id} className={`tn-suggestion ${s.visibility !== 'team' ? 'private' : ''} ${s.acknowledged ? 'addressed' : ''}`}>
                <div className="d-flex gap-2 align-items-start">
                  <Avatar user={author} size="sm" />
                  <div className="flex-grow-1 min-w-0">
                    <div className="d-flex flex-wrap gap-2 align-items-center">
                      <strong className="small">{author?.name}</strong>
                      <span className={`tn-badge ${vis.tone}`}><i className={`bi ${vis.icon}`} aria-hidden="true" />{s.visibility === 'team' ? vis.label : `Private to ${recipientLabel(s)}`}</span>
                      {s.acknowledged && <span className="tn-badge done"><i className="bi bi-check2" aria-hidden="true" />Addressed</span>}
                      <time className="small-xs tn-faint ms-auto" title={formatDateTime(s.createdAt)}>{timeAgo(s.createdAt)}</time>
                    </div>
                    <div className="small-xs tn-muted">
                      <Link to={`${base}/projects/${s.projectId}`}>{projectsById[s.projectId]?.title}</Link> · {team?.name}
                    </div>
                    <p>{s.text}</p>
                    {(canAck || s.authorId === user.id) && (
                      <div className="d-flex gap-2 mt-2">
                        {canAck && <button type="button" className={`btn btn-sm ${s.acknowledged ? 'btn-light' : 'btn-outline-primary'}`} onClick={() => ack(s.id)}><i className={`bi ${s.acknowledged ? 'bi-arrow-counterclockwise' : 'bi-check2'}`} /> {s.acknowledged ? 'Reopen' : 'Mark as addressed'}</button>}
                        {s.authorId === user.id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToDelete(s)}><i className="bi bi-trash3" /> Delete</button>}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          }) : (
            <Card><EmptyState icon="bi-chat-square-quote" title={suggestions.length ? 'Nothing here' : 'No suggestions yet'} message={suggestions.length ? 'Try a different filter.' : isPanel ? 'Look at a project’s progress, then send the team a suggestion.' : 'Suggestions from the review panel will appear here.'} /></Card>
          )}
        </div>
      </div>
      <ConfirmDialog open={Boolean(toDelete)} onClose={() => setToDelete(null)} pending={removing} onConfirm={async () => { await remove(toDelete.id); setToDelete(null); }} title="Delete this suggestion?" message="It will be removed for everyone who can see it." confirmLabel="Delete" />
    </>
  );
}

function SuggestionForm({ projects, initialProject }) {
  const { usersById, teamsById, actions } = useData();
  const [v, setV] = useState({ projectId: projects.some((p) => p.id === initialProject) ? initialProject : projects.length === 1 ? projects[0].id : '', visibility: 'team', recipientId: '', text: '' });
  const [errors, setErrors] = useState({});
  const [send, sending] = useAsyncAction(actions.createSuggestion, 'Suggestion sent');
  const team = teamsById[projects.find((p) => p.id === v.projectId)?.teamId];
  const members = team?.members.filter((m) => m.userId !== team.leaderId) || [];

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!v.projectId) errs.projectId = 'Choose a project.';
    if (v.visibility === 'member' && !v.recipientId) errs.recipientId = 'Choose the member.';
    if (!v.text.trim()) errs.text = 'Write your suggestion.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const ok = await send(v);
    if (ok) setV((s) => ({ ...s, text: '', recipientId: '' }));
  };

  return (
    <Card title="New suggestion" subtitle="Panel members can view progress and suggest – they can’t change tasks or reviews.">
      {!projects.length ? <p className="small tn-muted mb-0">You are not on any review panel yet. The project coordinator assigns panels.</p> : (
        <form onSubmit={submit} noValidate>
          <Field label="Project" htmlFor="sg-project" error={errors.projectId}>
            <select id="sg-project" className={`form-select ${errors.projectId ? 'is-invalid' : ''}`} value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value, recipientId: '' })}>
              <option value="">Choose a project…</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title} · {teamsById[p.teamId]?.name}</option>)}
            </select>
          </Field>
          <span className="form-label d-block">Send to</span>
          <div className="tn-segmented mb-3 flex-wrap" role="radiogroup" aria-label="Who can see this suggestion">
            {Object.entries(SUGGESTION_VISIBILITY).map(([key, meta]) => (
              <button key={key} type="button" role="radio" aria-checked={v.visibility === key} className={v.visibility === key ? 'active' : ''} onClick={() => setV({ ...v, visibility: key, recipientId: '' })}>
                <i className={`bi ${meta.icon}`} aria-hidden="true" /> {key === 'team' ? 'Whole team' : key === 'leader' ? 'Leader only' : 'One member'}
              </button>
            ))}
          </div>
          {v.visibility === 'leader' && team && <p className="small tn-muted">Only <strong>{usersById[team.leaderId]?.name}</strong> (team leader) will see this.</p>}
          {v.visibility === 'team' && <p className="small tn-muted">Visible to every member, the leader, the guide and the coordinator.</p>}
          {v.visibility === 'member' && (
            <Field label="Member" htmlFor="sg-member" error={errors.recipientId} hint="Only this member will see the suggestion.">
              <select id="sg-member" className={`form-select ${errors.recipientId ? 'is-invalid' : ''}`} value={v.recipientId} onChange={(e) => setV({ ...v, recipientId: e.target.value })} disabled={!team}>
                <option value="">{team ? 'Choose a member…' : 'Choose a project first'}</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{usersById[m.userId]?.name} · {m.role}</option>)}
              </select>
            </Field>
          )}
          <Field label="Suggestion" htmlFor="sg-text" error={errors.text}>
            <textarea id="sg-text" className={`form-control ${errors.text ? 'is-invalid' : ''}`} rows={4} maxLength={1000} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} placeholder="What should the team improve or focus on before the next review?" />
          </Field>
          <div className="d-flex justify-content-between align-items-center">
            <span className="small-xs tn-faint">{v.text.length}/1000</span>
            <button type="submit" className="btn btn-primary" disabled={sending}>{sending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} <i className="bi bi-send" /> Send suggestion</button>
          </div>
        </form>
      )}
    </Card>
  );
}
