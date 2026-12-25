// File names are checked before a local hash or a hosted transfer. Matching a
// name never grants access or establishes the type of the bytes.
const project = Object.freeze({
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  pdf: 'application/pdf',
  txt: 'text/plain',
});
const shared = Object.freeze({ zip: 'application/zip', mp4: 'video/mp4', m4v: 'video/mp4' });
const ticket = Object.freeze({
  ...project,
  ...shared,
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  mov: 'video/quicktime',
  webm: 'video/webm',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
});
const knowledge = Object.freeze({
  ...shared,
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  m4a: 'audio/mp4',
});
const types = (extensions) => Object.freeze([...new Set(Object.values(extensions))]);
export const projectFileTypes = types(project);
export const ticketFileTypes = types(ticket);
export const knowledgeFileTypes = types(knowledge);

// Preserve the general name check separately from the allowed destinations.
// HTML is absent from every upload list.
const extensions = Object.freeze({
  ...ticket,
  ...knowledge,
  html: 'text/html',
  htm: 'text/html',
});

// Documentation accepts the project originals plus the additional media
// above. Do not infer a type from ticket-only formats or legacy HTML.
export function knowledgeFileType(extension) {
  if (Object.hasOwn(project, extension)) {
    return project[extension];
  }
  return Object.hasOwn(knowledge, extension) ? knowledge[extension] : undefined;
}

export function matchesAttachmentName(name, type) {
  // eslint-disable-next-line no-control-regex -- Match the shared file name contract.
  if (typeof name !== 'string' || name.length > 200 || /[\u0000-\u001f/\\]/.test(name)) {
    return false;
  }
  const extension = name.toLowerCase().split('.').at(-1);
  return Object.hasOwn(extensions, extension) && extensions[extension] === type;
}
