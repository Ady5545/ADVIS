const { createHash } = require('node:crypto');

const hash = text => createHash('sha256').update(text).digest('hex');

function selectOwnerContext({ memories, projects, histories, requestedProject, conversationId }) {
  const requested = typeof requestedProject === 'string' && requestedProject.length > 0 && requestedProject.length <= 140;
  const project = requested ? projects.find(row => row.id === requestedProject) : undefined;
  const projectId = project?.id ?? null;
  const missing = requested && !project;
  const scope = missing ? 'missing:' + requestedProject : project ? 'project:' + projectId : 'personal';
  const prefix = 'w_' + hash(scope).slice(0, 16) + '_';
  const id = typeof conversationId === 'string' && /^[A-Za-z0-9_-]{8,120}$/.test(conversationId) ? conversationId : 'primary';
  // An opaque key received from History can be resumed only within its original scope.
  const key = id.startsWith(prefix) && /^w_[a-f0-9]{16}_[a-f0-9]{32}$/.test(id)
    ? id : prefix + hash(id).slice(0, 32);
  const recent = Array.isArray(histories[key]) ? histories[key].slice(-24) : [];
  return {
    projectId,
    key,
    memories: missing ? [] : memories.filter(row => (row.projectId || null) === projectId),
    projects: project ? [project] : [],
    recent,
  };
}

module.exports = { selectOwnerContext };
