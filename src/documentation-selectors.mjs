// Only structural selectors have product meaning. Page titles, code blocks,
// diagrams, lessons and ordinary attachments remain user-authored content.
const retiredPageFields = new Set([
  'guide',
  'design',
  'designExpectation',
  'designCriteria',
  'designAssessment',
  'designImageStamps',
  'designReview',
  'designThread',
]);
const retiredPageKinds = new Set(['guide', 'graph', 'skill', 'skills', 'playbooks', 'design']);
export function isDocumentationPage(page) {
  if (!page || typeof page !== 'object' || Array.isArray(page)) {
    return false;
  }
  if (
    retiredPageKinds.has(page.kind) ||
    (typeof page.kind === 'string' && page.kind.startsWith('design-')) ||
    Object.keys(page).some((key) => retiredPageFields.has(key))
  ) {
    return false;
  }
  if (!Array.isArray(page.blocks)) {
    return true;
  }
  for (const block of page.blocks) {
    const link = block?.component;
    if (link === undefined || link === null) {
      continue;
    }
    const task =
      link.kind === 'task' && typeof link.scope === 'string' && link.scope.startsWith('project:');
    const guide =
      link.kind === 'guide' && typeof link.scope === 'string' && link.scope.startsWith('memory:');
    const presentation = task ? ['link', 'card', 'status', 'checklist', 'table'] : ['link', 'card'];
    if (
      !(task || guide) ||
      !presentation.includes(link.presentation) ||
      Object.hasOwn(link, 'designView') ||
      (link.tableColumns &&
        (!Array.isArray(link.tableColumns) ||
          link.tableColumns.some((column) => !['status', 'revision'].includes(column)))) ||
      (link.tableOrder && !['Rank', 'Priority', 'DueDate', 'Newest'].includes(link.tableOrder))
    ) {
      return false;
    }
  }
  return true;
}
