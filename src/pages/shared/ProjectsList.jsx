import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { PageHeader } from '../../components/common/PageHeader';
import { Segmented } from '../../components/common/Tabs';
import { EmptyState } from '../../components/common/EmptyState';
import { ProjectCard } from '../../components/projects/ProjectCard';

export default function ProjectsList() {
  const { user } = useAuth();
  const { projects } = useScope();
  const base = useRoleBase();
  const [status, setStatus] = useState('All');
  const [q, setQ] = useState('');

  const list = useMemo(() => projects.filter((p) => {
    if (status === 'Active' && p.status === 'Completed') return false;
    if (status === 'Completed' && p.status !== 'Completed') return false;
    return !q.trim() || `${p.title} ${p.description}`.toLowerCase().includes(q.trim().toLowerCase());
  }), [projects, status, q]);

  const titles = { student: ['My Projects', 'Projects your teams are working on.'], leader: ['Projects', 'Projects for the teams you lead.'], faculty: ['Project Monitoring', 'Every project guided by you, with live progress.'], coordinator: ['All Projects', 'Every project in the department, with live progress.'], panel: ['Assigned Projects', 'Projects on your review panel. View only – send feedback from Suggestions.'] };
  const [title, description] = titles[user.role];

  return (
    <>
      <PageHeader title={title} description={description} actions={user.role === 'leader' && <Link to={`${base}/projects/new`} className="btn btn-primary"><i className="bi bi-folder-plus" /> Create project</Link>} />
      <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
        <Segmented
          label="Filter projects"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'All', label: 'All', count: projects.length },
            { value: 'Active', label: 'Ongoing', count: projects.filter((p) => p.status !== 'Completed').length },
            { value: 'Completed', label: 'Completed', count: projects.filter((p) => p.status === 'Completed').length },
          ]}
        />
        <div className="tn-input-icon ms-md-auto" style={{ minWidth: 240 }}>
          <i className="bi bi-search" aria-hidden="true" />
          <input type="search" className="form-control form-control-sm" placeholder="Search projects" aria-label="Search projects" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {list.length ? (
        <div className="row g-3">
          {list.map((p) => <div className="col-md-6 col-xxl-4" key={p.id}><ProjectCard project={p} /></div>)}
        </div>
      ) : (
        <div className="tn-card">
          <EmptyState
            icon="bi-folder2-open"
            title={projects.length ? 'No projects match' : 'No projects yet'}
            message={projects.length ? 'Try another filter or search term.' : user.role === 'leader' ? 'Create your first project and start assigning tasks to your team.' : user.role === 'panel' ? 'Projects appear here when the coordinator adds you to a review panel.' : 'You’ll see projects here once your team leader adds you to one.'}
            action={user.role === 'leader' && !projects.length && <Link to={`${base}/projects/new`} className="btn btn-primary btn-sm">Create project</Link>}
          />
        </div>
      )}
    </>
  );
}
