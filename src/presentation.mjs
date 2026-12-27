/** Hide operational limit tables from routine MCP identity/capability results;
 * the server remains responsible for enforcement and actionable errors. */
export function agentPresentation(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return value;
  }
  const { rateLimits, ...result } = value;
  if (rateLimits?.tier) {
    result.plan = { Free: 'Free', Starter: 'Starter', Pro: 'Pro' }[rateLimits.tier] ?? 'Unknown';
  }
  return result;
}

/** Discovery only describes the connected profile. Effective project membership,
 * contribution mode and per-ticket authorization are checked by the service. */
export function withFeedbackDiscovery(capabilities) {
  const { permissions, collections } = capabilities ?? {};
  const commands = Array.isArray(capabilities?.commands) ? capabilities.commands : [];
  // Older servers only returned permissions. An explicit inventory can narrow
  // those grants, for example on a connection sharing only Documentation.
  const canRead = (permission, id) =>
    Array.isArray(permissions) &&
    permissions.includes(permission) &&
    (collections === undefined ||
      (Array.isArray(collections) && collections.some((entry) => entry?.id === id)));
  const canReadTickets = canRead('tasks:read', 'tasks');
  const canCheckAlerts =
    capabilities?.notificationSettingsRead === true &&
    Array.isArray(permissions) &&
    permissions.includes('notifications:read');
  // These hints describe this session. They never infer a subscription, a
  // stored preference or the arrival of a push notification from a grant.
  const ticketAlerts = canReadTickets && {
    workflowTopic: 'projects',
    follow:
      permissions.includes('tasks:follow') &&
      commands.some((command) => command.kind === 'task.follow')
        ? 'Read following on the selected ticket before changing your subscription with task.follow.'
        : 'Read following on the selected ticket. This profile cannot change the subscription.',
    projects: !canCheckAlerts
      ? 'This profile cannot verify notification choices.'
      : capabilities.notificationSettingsWrite === true &&
          permissions.includes('notifications:write')
        ? 'Read tasker_notification_settings. Ask before changing any personal choice.'
        : 'This profile can read tasker_notification_settings but cannot change those choices.',
    purposes:
      'projects covers assignments to you. Check mentions separately. project_questions covers openings and closures for recipients. Answers never trigger alerts. Check ticket_comments and ticket_updates for a followed ticket. Agent activity also needs agent_activity.',
    delivery: 'Following and a saved preference cannot confirm device delivery.',
  };
  return {
    ...capabilities,
    ...(ticketAlerts ? { ticketAlerts } : {}),
    firstMission: {
      workflowTopic: 'first-mission',
      canListProjects: canRead('projects:read', 'project'),
      canReadTickets,
      runCommands: commands
        .map((command) => command.kind)
        .filter((kind) =>
          ['run.claim', 'run.patch', 'run.pause', 'run.resume', 'run.finish'].includes(kind),
        ),
      projectCheck:
        'Read the selected project to confirm agent contributions and current membership.',
    },
    feedback: {
      types: ['BugReport', 'FeatureRequest'],
      capabilitiesTool: 'tasker_feedback_capabilities',
      workflowTopic: 'feedback',
      prepareTool: 'tasker_feedback_prepare',
      submitTool: 'tasker_feedback_submit',
      guidance:
        'Check the dedicated capabilities tool for current permissions. If it is missing in ChatGPT, refresh tools in the plugin settings and open a new chat.',
    },
  };
}
