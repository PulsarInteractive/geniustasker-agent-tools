// Shared by the local client and hosted MCP. This is offline help, not an
// access decision. The live catalog, account, profile and record govern writes.
const recovery =
  'If the outcome is uncertain, keep the same prepared operation and arguments. On a confirmed conflict, reread the affected records, reconcile the change and prepare a new operation only if still authorized.';

const checklist =
  'Read checklist by taskId. Target the item ID. Under your own live claim use run.checklist instead. ';
const task = 'Read the ticket by ID and use its current revision. ';
const root = 'Read the project root and use its ID and current revision. ';
const run = 'Use your own live run ID and current run revision. ';
const draft =
  'For a private draft, use tasker_memory_draft and tasker_memory_edit_draft with baseRevision and draftRevision. Publish only the approved page. ';
const folder = 'For a Documentation folder use memory.page.create with directory true.';
const brief = JSON.stringify([{ insert: 'Review the first draft.\n' }]);
const ticketTitle = 'Print the attendee badges';
const paragraph = { id: 'intro', kind: 'markdown', text: 'How the review works.' };

const guidance = {
  'ticket.create': [
    'planning',
    'New UUID, null expectedRevision. In Basic use Ticket, omit parent and planning, then task.update. In Details put existing phase tag IDs in planning.tags and approved userId in planning.owner with changeOwner. Only use parent for hierarchy. Repeat title in details. Use details for prerequisites and agreed deadlines. New rich text needs expectedDocumentVersion 0.',
    {
      title: ticketTitle,
      kind: 'Ticket',
      details: {
        title: ticketTitle,
        description: 'One badge per attendee on the approved list.',
        estimateDays: 0.5,
        enableDueDate: true,
        dueDate: '2027-01-15T16:00:00+01:00',
        dependencies: ['export-ticket-id'],
        documentContent: JSON.stringify([{ insert: 'Compare the badge count with the export.\n' }]),
        expectedDocumentVersion: 0,
      },
      planning: { changeOwner: true, owner: 'print-user-id', tags: ['print-tag-id'] },
    },
  ],
  'ticket.brief.save': [
    'planning',
    'Read tasks by ID and documents by taskId via tasker_read_tasks, following any continuation. Target the document ID with its expectedRevision. Only for a confirmed new brief use a fresh ID and null expectedRevision. Set task and taskRevision from the current ticket. Send the full serialized Quill Delta. Preserve other text, attributes, embeds, images and checklist sections. Wait for any active claim to end. Reread the brief to verify.',
    { task: 'ticket-id', taskRevision: '8', content: brief },
  ],
  'ticket.plan': [
    'planning',
    root +
      'Details projects only. Each changes entry needs task and numeric expectedVersion from that ticket’s revision. For requested moves pair changeParent with parent. For assignments pair changeOwner with owner using the approved member’s userId. In Basic use task.update with the ticket revision for assignments. Use task.update for dependencies. Verify affected tickets.',
    { changes: [{ task: 'ticket-id', expectedVersion: 8, priority: 'High' }] },
  ],
  'task.create': [
    'planning',
    'Match existing work first. Use a new ID and null expectedRevision per result. Group phases with existing project tag IDs in tags. In Basic or Details assign by approved userId. Verify the owner. Base estimateDays on effort. Pair enableDueDate=true with a zoned dueDate only for an agreed deadline. Use checklist.create for small checks, dependencies for required outputs and ticket.create for hierarchy or rich text.',
    {
      title: 'Export the approved attendee list',
      description: 'The file contains one row per confirmed attendee and excludes cancellations.',
      owner: 'registration-user-id',
      tags: ['prep-tag-id'],
      estimateDays: 0.5,
      importance: 'Important',
      importanceReason: 'The venue needs this list to print the badges.',
    },
  ],
  'task.update': [
    'planning',
    task +
      'Send only authorized fields. In Basic or Details assign by approved userId. To add a phase, read tags in this project and merge its ID with existing tags. Put dependencies on the waiting ticket for real blockers. Both lists replace. Preserve other tags and prerequisites. Never build from partial reads. For an agreed deadline pair enableDueDate=true with zoned dueDate. Use ticket.brief.save for rich text, ticket.plan for placement in Details and run.patch under your own claim. Check availability before changing status.',
    {
      tags: ['venue-tag-id', 'print-tag-id'],
      dependencies: ['existing-prerequisite-id', 'export-ticket-id'],
    },
  ],
  'task.report': [
    'project-work',
    task +
      'Working, NeedsInformation and NeedsReview describe current work. Use project tags for release phases. Include nextSteps for a waiting phase. Use HTTPS links for evidence. Read back workPhase and the immutable report in comments. Correct mistakes with a new report.',
    {
      phase: 'NeedsInformation',
      summary: 'The draft is ready for review.',
      nextSteps: 'Confirm the review date.',
      evidence: [],
      mentions: [],
    },
  ],
  'task.follow': [
    'project-work',
    task +
      'Offer to follow a key handoff when useful. Only on request, set follow for the connected person on this ticket with tasks:read and tasks:follow. Skip a matching current state. For an explicit opt-out on reassignment, following false alone is inconclusive. Check the original receipt first. Retry an uncertain operation unchanged in the original session on the same connection and profile. Without a confirmed opt-out, send data.follow false once for this ticket. Verify following. For alerts check ticket_comments or ticket_updates, plus agent_activity for agent actions. Keep settings unchanged. Delivery is unconfirmed.',
    { follow: true },
  ],
  'task.archive': [
    'archives',
    task + 'Confirm archival of this ticket. Check the archive and keep the original ID.',
  ],
  'task.restore': [
    'archives',
    'Confirm the exact archived ticket and its revision. Restore only on request, then verify the active ticket by ID.',
  ],
  'task.delete': [
    'storage',
    task +
      'Confirm permanent removal of this one ticket. Never substitute deletion for archiving or use repeated deletes for bulk cleanup.',
  ],
  'task.pause': [
    'planning',
    task +
      'Record the reason for an actual interruption and concrete nextSteps. Under your own claim use run.pause.',
  ],
  'task.resume': [
    'planning',
    task +
      'Check the pause and current availability. Resume when work actually continues. Under your own claim use run.resume.',
  ],
  'task.lock': [
    'planning',
    task +
      'Describe the real blocker in reason. Use task.pause for an interruption and run.lock under your own claim.',
  ],
  'task.unlock': [
    'planning',
    task +
      'Remove only an authorized manual lock. Reread availability because prerequisites can still block work. Under your own claim use run.unlock.',
  ],

  'checklist.create': [
    'checklist',
    checklist +
      'Check capabilities. Keep checks for the same outcome here. A separate owner or deadline needs a ticket. Use a new item UUID and null expectedRevision. For a named section read the existing brief and use its exact sectionId. Omit sectionId for the default list.',
    { task: 'export-ticket-id', title: 'Check that cancelled registrations are absent' },
  ],
  'checklist.update': [
    'checklist',
    checklist +
      'Use the item revision and set title or an explicit checked boolean. Verify the item and task totals. Completing a list does not complete the ticket.',
    { task: 'ticket-id', checked: true },
  ],
  'checklist.move': [
    'checklist',
    checklist +
      'Swap adjacent items using the current item revision, neighborId and neighborRevision. Reread the order after the move.',
  ],
  'checklist.remove': [
    'checklist',
    checklist +
      'Confirm removal of just this item. Supply its current revision and parent task. Check the remaining order.',
  ],
  'comment.create': [
    'project-work',
    'Read comments by taskId. Use a new comment ID, null expectedRevision, the parent task ID and the intended text. For mentions use the approved project members’ userId values. Verify the saved comment and mentions. Files are ticket attachments. Check both actions first, then verify the attachment before commenting. A failed comment never requires reattaching a saved file.',
    { task: 'ticket-id', text: 'Ready for review.', mentions: [] },
  ],
  'comment.update': [
    'project-work',
    'Select the original comment ID and revision from comments by taskId. Edit only a comment authored by this profile. Preserve intended mentions. Correct a work report with a new task.report.',
  ],
  'comment.delete': [
    'project-work',
    'Confirm the exact comment ID and revision. Only remove an ordinary comment authored by this profile. Leave reports and approval records intact.',
  ],
  'document.create': [
    'planning',
    'Create a project document with a new ID and null expectedRevision. Resolve folder through documentFolders. Use memory.page.create for Documentation and ticket.brief.save for a ticket brief.',
    { title: 'Review process', content: '# Review\n\nRead the draft.' },
  ],
  'document.update': [
    'planning',
    'Target the ID and revision from projectDocuments. Preserve unrelated content and folder placement. Use ticket.brief.save for a ticket brief and memory.page.update for a Documentation page.',
  ],
  'document.delete': [
    'planning',
    'Confirm the project document ID and revision from projectDocuments. This does not select a ticket brief or a Documentation page.',
  ],
  'folder.create': [
    'planning',
    'Resolve an optional parent in documentFolders. Use a new project folder ID, null expectedRevision and a name. ' +
      folder,
  ],
  'folder.update': [
    'planning',
    'Read documentFolders for the project folder ID, revision and parent. Check the proposed ancestry before moving a folder. ' +
      folder,
  ],
  'folder.delete': [
    'planning',
    'Confirm the project folder and current revision in documentFolders. Inspect its children first. Never remove children to force a deletion.',
  ],

  'memory.create': [
    'memory',
    'Check for an existing library first. New spaces require memory:write and allResources on both grants. Choose a UUID v4 and use it as id, initial epoch and the suffix in memory:<id>. Use null expectedRevision. A Documentation space has kind library. Read the returned scope directly even if a list still omits it.',
    { title: 'Team handbook', kind: 'library' },
  ],
  'memory.update': [
    'memory',
    'Read the Documentation space root using tasker_read_memory. Use its ID and revision. Preserve existing roles and instructions unless the requested change explicitly includes them.',
  ],
  'memory.page.create': [
    'memory-editorial',
    'This creates a shared page. ' +
      draft +
      'Check path, parentId and order via tasker_memory_tree. Use a new ID, null expectedRevision and stable block IDs. Folders use directory true. Replace sample IDs and sources. Reuse identical assets in this space. Verify with tasker_memory_view_image at the saved page revision.',
    {
      title: 'Collect your badge',
      path: 'visitors/arrival',
      parentId: 'visitor-guide',
      order: 2,
      blocks: [
        {
          id: 'check-in',
          kind: 'markdown',
          text: 'Show your booking at Desk B or, after hours, at reception.',
        },
        {
          id: 'desk-map',
          kind: 'image',
          assetId: 'published-map-id',
          text: '',
          alt: 'Desk B is left of the stairs.',
          caption: 'Step-free access via Main Hall. Visitor map, rev. 3.',
        },
      ],
    },
  ],
  'memory.page.update': [
    'memory-editorial',
    'This edits the shared page. ' +
      draft +
      'Read pages by ID with tasker_read_memory and use the current page revision. When sending blocks, include the complete ordered list and preserve IDs, references and untouched content. Use memory.page.proposeRevision for a tracked decision. Verify the edited section.',
    { blocks: [paragraph], changeReason: 'Clarify the review process.' },
  ],
  'memory.page.delete': [
    'memory-history',
    'Confirm the page ID and revision. This retires one note and preserves history. A folder, a page with children or an entire space cannot be retired this way. Never delete children to get around a refusal.',
  ],
  'memory.page.restore': [
    'memory-history',
    'Review tasker_memory_history and tasker_memory_diff. Confirm the selected earlier revision in data.revision and keep the current page revision as expectedRevision. Verify the restored text. Tracked decisions require a proposal.',
  ],
  'memory.page.proposeRevision': [
    'memory-editorial',
    'Read the current page and target its ID and revision. Quote original exactly once in the chosen blockId. Provide a replacement and verified evidenceKind and evidenceRef. Submitting a proposal leaves the published decision with its human reviewer.',
  ],
  'project.create': [
    'projects',
    'Confirm project creation and check the required consent. Choose a UUID v4 for id, initial epoch and the suffix in project:<id>. Use null expectedRevision and verify the resulting project.',
  ],
  'project.update': [
    'projects',
    root + 'Include only requested shared settings. Reread the project to verify the result.',
  ],
  'project.features': [
    'projects',
    root +
      'Review hierarchy and timeZone with the user. Preserve unrelated choices and verify the changes across affected tickets.',
  ],
  'project.configureDocumentation': [
    'memory-editorial',
    root +
      'Read tasker_project_documentation. Stop on documentation null. A readable policy with memoryId null has no link. Only the owner may link with projects:write and memory:read on the destination. Copy the full policy into data.documentation, change only authorized fields, use the raw memoryId and verify the link and destination separately.',
  ],
  'project.configureInstructions': [
    'projects',
    root +
      'Requires the owner and an already enabled project. Read the full instructions, preserve existing guidance and verify the complete replacement.',
  ],
  'filter.create': [
    'planning',
    'Check filters for the same criteria. Choose a new ID and a shared name. Use the supported criteria with existing tags and project references.',
  ],
  'filter.update': [
    'planning',
    'Read the current filter and revision from filters. Preserve unrelated criteria and verify the saved filter in this project.',
  ],
  'filter.delete': [
    'planning',
    'Confirm the exact shared filter ID and current revision. Removing a filter leaves matching tickets intact.',
  ],
  'tag.create': [
    'planning',
    'Read tags in this project first. Reuse an existing match. Propose a missing shared label for a recurring phase. Create only with approval, tasks:write and project administration rights. Use a fresh ID, null expectedRevision, a name of 2 to 14 characters and integer colors. Verify the ID before assigning. Creating a tag does not label tickets.',
    { name: 'Print', backgroundColor: -14273705, textColor: -1 },
  ],
  'tag.update': [
    'planning',
    'Use the ID and revision from tags. A rename or color change affects the shared project. Verify the saved values.',
  ],
  'tag.delete': [
    'planning',
    'Read the tag by ID, review affected tickets and filters, then confirm removal of that specific shared tag.',
  ],
  'schedule.create': [
    'planning',
    'Resolve the intended time zone before selecting period, interval and startTime. Use timeZoneId and check the owner and dependencies. occurrenceMinutes estimates the duration of one occurrence.',
  ],
  'schedule.update': [
    'planning',
    'Read the current record in schedules. Keep unrelated recurrence, time zone and dependency settings. Verify the next intended occurrence without writing scheduler state.',
  ],
  'schedule.delete': [
    'planning',
    'Confirm the schedule ID and revision. Removing a recurrence preserves previously generated tasks.',
  ],
  'goal.create': [
    'planning',
    'Agree the owner or team, start, period, interval and target taskNumber. Select a new goal ID and check the result with tasker_read_goals.',
  ],
  'goal.update': [
    'planning',
    'Read the goal by ID with tasker_read_goals. Use its revision and preserve unrelated owner, interval, target and alert settings.',
  ],
  'goal.delete': [
    'planning',
    'Confirm the goal and its owner or team. Remove only the selected goal using its current revision.',
  ],

  'question.create': [
    'project-work',
    'Read the target task and eligible members. Specify the exact eligibleUsers, a future closesAt and an answerKind. For Choices supply distinct options. For Text keep authors identifiable.',
  ],
  'question.close': [
    'project-work',
    'Review the question and its current revision in questions. Confirm that answers should close now. Leave the human participants’ answers unchanged.',
  ],
  'approval.request': [
    'project-work',
    'Use a fresh request UUID, the ticket ID and current taskRevision. Describe one precise action in actionJson. Set approver to the eligible human’s userId and give a future expiry. Wait for that person’s decision.',
  ],
  'approval.cancel': [
    'project-work',
    'Read the approval in comments. Use the current comment ID and revision and the original requestVersion. Confirm cancellation of the exact request.',
  ],
  'approval.consume': [
    'project-work',
    'Read the decision in comments. Verify the approval still matches the intended action. Use the current comment revision, original requestVersion and identical actionJson. Consumption does not execute the external action.',
  ],
  'intent.change': [
    'intents',
    'Read tasker_intents. For a change use tasker_intent_preview and review all replacements. Set the outer id to the connected owner and use intentRevision as both revisions. For cancellation target only the confirmed intent.',
  ],

  'run.claim': [
    'runs',
    'Read the open ticket, its taskRevision and current claims. Claim only work you are authorized to perform. Save the returned run ID and revision. Check the ticket separately before reporting that work has started.',
  ],
  'run.checkpoint': [
    'runs',
    run +
      'Report the current state and a factual summary. Record a clear next step when waiting. A checkpoint does not complete the task.',
  ],
  'run.patch': [
    'runs',
    run +
      'Read taskRevision and check task.update for allowed patch fields. Starting work can require an explicit InProgress change. Verify the ticket separately.',
  ],
  'run.checklist': [
    'checklist',
    run +
      'Read taskRevision, the item and any adjacent neighbor. Supply the intended change. Verify the item and ticket totals even if the receipt only identifies the run.',
  ],
  'run.pause': [
    'runs',
    run +
      'Read taskRevision. Record a real interruption with reason and nextSteps, then verify both run and ticket.',
  ],
  'run.resume': [
    'runs',
    run +
      'Read taskRevision and verify availability. Resume only when work actually continues, then reread the task.',
  ],
  'run.lock': [
    'runs',
    run +
      'Use the current taskRevision and describe the actual blocker. Verify the task and run after the change.',
  ],
  'run.unlock': [
    'runs',
    run +
      'Use taskRevision from the current task. Clear only the authorized manual lock and check remaining dependencies.',
  ],
  'run.finish': [
    'runs',
    run +
      'Record the verified outcome and any remaining steps. Finish this run once. Check the ticket separately before claiming its completion.',
  ],

  'protocol.publish': [
    'protocols',
    'Use a new version ID. Read the previous definition before setting previousVersionId. Preserve human choices and check the immutable version after publishing.',
  ],
  'protocol.start': [
    'protocols',
    'Review tasker_protocol_preview for the selected protocolVersionId and bindings. Confirm the intended instance, project and steps before starting. Keep the saved instance ID and digest.',
  ],
  'protocol.apply': [
    'protocols',
    'Read the current protocolInstances record by ID. Use its revision, digest and next offset. Apply the authorized batch only and verify the returned progress before continuing.',
  ],
  'protocol.cancel': [
    'protocols',
    'Read the current protocol instance and confirm cancellation. Verify which steps were already created instead of assuming they were removed.',
  ],

  'metric.create': [
    'metrics',
    'Check for an existing definition with the same meaning and scope. Choose a lowercase UUID and stable key, unit and measurement configuration. Personal writers must be empty.',
  ],
  'metric.update': [
    'metrics',
    'Read the definition and its revision. Preserve its key and review measurement changes. Recheck measurementVersion before recording new observations.',
  ],
  'metric.delete': [
    'metrics',
    'Confirm the exact definition, scope and revision. Review linked goals and observations. Use metric.void for a single invalid observation.',
  ],
  'metric.goal.create': [
    'metrics',
    'Read the target definition and existing goals. Choose a new goal ID. Check unit, comparison and time window against the requested target.',
  ],
  'metric.goal.update': [
    'metrics',
    'Read the exact goal and parent definition. Preserve unrelated configuration and verify the result in the same scope.',
  ],
  'metric.goal.delete': [
    'metrics',
    'Confirm the goal ID, current revision and scope. Keep the underlying definition and observations separate.',
  ],
  'metric.record': [
    'metrics',
    'Read the exact definition and measurementVersion. Use a new observation UUID and stable sourceKey for the real event. Include observedAt with time zone. A Counter records a signed increment.',
  ],
  'metric.correct': [
    'metrics',
    'Read the existing observation and its revision. Correct that observation using the intended timestamp, measurement and a reason. Verify the correction in the same scope.',
  ],
  'metric.void': [
    'metrics',
    'Confirm the observation ID and current revision. Give a reason and check the saved result before reporting the observation as void.',
  ],
};

// Return a fresh example for each caller. Never interpolate workspace data or
// turn a help lookup into a remote read.
export function commandGuidance(kind) {
  if (!Object.hasOwn(guidance, kind)) {
    return undefined;
  }
  const [workflow, instruction, exampleData] = guidance[kind];
  return {
    workflow,
    instruction,
    ...(exampleData ? { exampleData: structuredClone(exampleData) } : {}),
    recovery,
  };
}
