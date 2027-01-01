import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { authService } from '../../services/authService';
import { projectGuideId } from '../../utils/guides';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Person } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog } from '../../components/common/Modal';
import { ProgressBar } from '../../components/common/Progress';
import { TeamFormModal } from '../../components/team/TeamFormModal';
import { MEMBER_ROLES } from '../../utils/constants';
import { formatDate } from '../../utils/helpers';
import { memberMetrics } from '../../utils/progress';

export default function TeamManagement() {
  const { usersById, actions, tasks: allTasks } = useData();
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const { teams, projects, tasks } = useScope();
  const [params, setParams] = useSearchParams();
  const teamId = params.get('team') && teams.some((t) => t.id === params.get('team')) ? params.get('team') : teams[0]?.id;
  const team = teams.find((t) => t.id === teamId);
  const [teamModal, setTeamModal] = useState(null); // 'create' | 'edit'
  const [toRemove, setToRemove] = useState(null);
  const [toLead, setToLead] = useState(null);
  const [handingOver, setHandingOver] = useState(false);
  const [createTeam, creating] = useAsyncAction(actions.createTeam, (t) => `Team “${t.name}” created`);
  const [updateTeam, updating] = useAsyncAction(actions.updateTeam, 'Team saved');
  const [updateRole] = useAsyncAction(actions.updateMemberRole, (_r, _t, _u, role) => `Role changed to ${role}`);
  const [removeMember, removing] = useAsyncAction(actions.removeMember, 'Member removed from the team');

  const teamProjects = projects.filter((p) => p.teamId === teamId);
  const teamTasks = tasks.filter((t) => teamProjects.some((p) => p.id === t.projectId));

  const onCreate = async (v) => {
    const t = await createTeam(v);
    if (t) setParams({ team: t.id });
    return t;
  };

  return (
    <>
      <PageHeader
        title="Team Management"
        description="Manage who is on each team, their roles and their workload."
        actions={(
          <>
            <button type="button" className="btn btn-light" onClick={() => setTeamModal('create')}><i className="bi bi-people" /> Create team</button>
            {team && <Link to={`/leader/team/add?team=${team.id}`} className="btn btn-primary"><i className="bi bi-person-plus" /> Add member</Link>}
          </>
        )}
      />

      {!team ? (
        <div className="tn-card"><EmptyState icon="bi-people" title="No teams yet" message="Create a team and choose your faculty guide to get started." action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setTeamModal('create')}>Create team</button>} /></div>
      ) : (
        <>
          {teams.length > 1 && (
            <div className="tn-segmented mb-3" role="tablist" aria-label="Teams">
              {teams.map((t) => <button key={t.id} type="button" className={t.id === teamId ? 'active' : ''} onClick={() => setParams({ team: t.id })}>{t.name}</button>)}
            </div>
          )}
          <div className="row g-4">
            <div className="col-xl-4">
              <Card title={team.name} actions={<button type="button" className="btn btn-ghost btn-sm" onClick={() => setTeamModal('edit')}><i className="bi bi-pencil" /> Edit</button>}>
                <p className="small tn-muted">{team.description || 'No description.'}</p>
                <dl className="tn-dl">
                  <dt>Default guide</dt><dd><Person user={usersById[team.facultyId]} meta={usersById[team.facultyId]?.designation} /></dd>
                  <dt>Members</dt><dd>{team.members.length}</dd>
                  <dt>Created</dt><dd>{formatDate(team.createdAt)}</dd>
                  <dt>Projects</dt>
                  <dd>{teamProjects.length ? teamProjects.map((p) => <div key={p.id} className="mb-1"><Link to={`/leader/projects/${p.id}`}>{p.title}</Link><div className="small-xs tn-muted">Guide: {usersById[projectGuideId(p, team)]?.name || '—'}</div></div>) : '—'}</dd>
                </dl>
              </Card>
            </div>
            <div className="col-xl-8">
              <Card title="Members" subtitle="Change roles inline. Workload counts tasks across this team’s projects." flush>
                <div className="table-responsive">
                  <table className="tn-table tn-table-stack">
                    <thead><tr><th>Member</th><th>Role</th><th>Tasks</th><th style={{ minWidth: 140 }}>Completion</th><th>Joined</th><th className="text-end">Actions</th></tr></thead>
                    <tbody>
                      {team.members.map((m) => {
                        const u = usersById[m.userId];
                        const mm = memberMetrics(m.userId, teamTasks, [], allTasks);
                        const isLeader = m.userId === team.leaderId;
                        return (
                          <tr key={m.userId}>
                            <td><Person user={u} meta={u?.email} /></td>
                            <td data-label="Role">
                              {isLeader ? <span className="tn-badge accent"><i className="bi bi-star-fill" /> Team Leader</span> : (
                                <select className="form-select form-select-sm" aria-label={`Role for ${u?.name}`} value={m.role} onChange={(e) => updateRole(team.id, m.userId, e.target.value)} style={{ minWidth: 170 }}>
                                  {MEMBER_ROLES.filter((r) => r !== 'Team Leader').map((r) => <option key={r}>{r}</option>)}
                                </select>
                              )}
                            </td>
                            <td data-label="Tasks" className="tabular">{mm.completed}/{mm.assigned}{mm.overdue > 0 && <span className="tn-badge overdue ms-2">{mm.overdue} overdue</span>}</td>
                            <td data-label="Completion"><div style={{ minWidth: 120 }}><ProgressBar value={mm.completionRate} size="sm" showValue /></div></td>
                            <td data-label="Joined" className="small">{formatDate(m.joinedAt)}</td>
                            <td data-label="Actions" className="text-end">
                              {!isLeader && team.leaderId === user.id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToLead({ ...m, name: u?.name })}><i className="bi bi-star" /> Make leader</button>}
                              {!isLeader && <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setToRemove({ ...m, name: u?.name, open: mm.pending })}><i className="bi bi-person-dash" /> Remove</button>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      <TeamFormModal open={teamModal === 'create'} onClose={() => setTeamModal(null)} onSubmit={onCreate} pending={creating} />
      {team && <TeamFormModal key={team.id} open={teamModal === 'edit'} onClose={() => setTeamModal(null)} initial={team} onSubmit={(v) => updateTeam(team.id, { name: v.name, description: v.description, facultyId: v.facultyId, applyToProjects: v.applyToProjects })} pending={updating} />}
      <ConfirmDialog
        open={Boolean(toRemove)}
        onClose={() => setToRemove(null)}
        pending={removing}
        onConfirm={async () => { await removeMember(team.id, toRemove.userId); setToRemove(null); }}
        title={`Remove ${toRemove?.name}?`}
        message={toRemove?.open ? `${toRemove.name} still has ${toRemove.open} open tasks. They will stay assigned until you reassign them from the Task List.` : `${toRemove?.name} will lose access to ${team?.name}’s projects.`}
        confirmLabel="Remove member"
      />
      <ConfirmDialog
        open={Boolean(toLead)}
        onClose={() => setToLead(null)}
        pending={handingOver}
        tone="primary"
        onConfirm={async () => {
          setHandingOver(true);
          try {
            await actions.transferLeadership(team.id, toLead.userId);
            updateUser(await authService.me(user.id));
            toast.success(`${toLead.name} is now the team leader`);
            setToLead(null);
            navigate('/student/dashboard', { replace: true });
          } catch (err) {
            toast.error(err.message);
          } finally {
            setHandingOver(false);
          }
        }}
        title={`Make ${toLead?.name} the team leader?`}
        message={`${toLead?.name} will lead ${team?.name} and manage its tasks and members. You stay in the team as ${toLead?.role}, with a student account. Only the new leader can hand it back.`}
        confirmLabel="Make leader"
      />
    </>
  );
}
