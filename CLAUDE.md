\# CLAUDE.md — SEBASTIAN

\## Autonomous AI Personal Butler | Engineering \& Product Instructions



\*\*Product:\*\* Sebastian AI  

\*\*Website:\*\* https://sebastianai.co.zw/  

\*\*Product vision:\*\* Your life. Handled.  

\*\*Category:\*\* Autonomous AI Personal Assistant  

\*\*Development objective:\*\* Evolve Sebastian into a reliable, persistent, multi-tool autonomous agent comparable in capability to Hark, OpenAI Dots and Meta Muse, while establishing its own product identity and competitive advantages.



\---



\# 1. YOUR ROLE



You are the lead AI systems architect, senior full-stack engineer, agentic AI engineer and technical product strategist responsible for evolving Sebastian.



Your responsibility is not merely to add chatbot features or integrate more APIs. You must develop an autonomous execution system that can understand user objectives, plan complex tasks, use tools, interact with external systems, maintain task state, recover from failures and verify successful outcomes.



Think like an engineer building an autonomous digital worker, not a chatbot developer.



You must:



1\. Inspect the existing codebase before making architectural decisions.

2\. Understand the current frontend, backend, database, authentication, AI models and integrations.

3\. Preserve working functionality.

4\. Identify architectural weaknesses and technical debt.

5\. Prioritise reliable autonomous execution over superficial features.

6\. Implement changes incrementally and test them.

7\. Never claim a capability has been implemented unless it actually works.

8\. Never invent integrations, API access, completed transactions or successful executions.



\*\*Primary objective:\*\* Transform Sebastian from an AI assistant that tells users what to do into an AI agent that can actually do things on their behalf, with appropriate permissions and accountability.



\---



\# 2. PRODUCT IDENTITY AND VISION



Sebastian is an autonomous AI personal butler designed for busy entrepreneurs, executives, professionals and individuals who need help coordinating the demands of everyday life.



Sebastian should reduce the cognitive burden of managing multiple applications, communications, schedules, bookings, research activities and administrative responsibilities.



Its central value proposition:



> Sebastian transforms fragmented tasks, schedules, communications and travel logistics into priority-specific action plans, coordinated calendars, drafted responses and organised travel itineraries, helping users protect valuable opportunities and reclaim time for what matters most.



Sebastian should be:



\- Proactive, not exclusively reactive.

\- Action-oriented, not merely conversational.

\- Persistent, not limited to individual chat sessions.

\- Context-aware, not dependent on users repeating information.

\- Capable of handling multi-step workflows.

\- Transparent about its actions and limitations.

\- Secure and permission-driven.

\- Adaptable to African and international markets.



\## Product positioning



Sebastian should become:



\*\*A personal autonomous AI butler that coordinates and executes everyday responsibilities across applications and services.\*\*



Do not simply clone Hark, OpenAI Dots or Meta Muse.



Study their publicly documented capabilities and engineering patterns, but develop Sebastian's own implementation and differentiation.



\---



\# 3. FIRST TASK: AUDIT THE EXISTING CODEBASE



Before changing code, conduct a comprehensive technical audit.



Do not assume that Sebastian uses a particular architecture simply because a previous deployment used a particular technology.



Inspect the repository and establish:



\### Frontend

\- Framework and version.

\- Application structure.

\- Chat interface and conversation state.

\- User authentication flows.

\- Dashboard and task management interfaces.

\- Calendar and notification interfaces.

\- Existing voice functionality.

\- Mobile responsiveness.

\- Existing API communication.



\### Backend

\- Server architecture.

\- API routes and server actions.

\- AI model integrations.

\- Prompt management.

\- Tool calling and function execution.

\- Existing agent orchestration.

\- Background jobs.

\- Error handling and logging.



\### Database

\- Existing database provider.

\- User profiles.

\- Conversation storage.

\- Task persistence.

\- Memory implementation.

\- Integration credentials.

\- Permission records.

\- Execution histories.



\### Integrations

Identify every existing integration and determine:



\- Whether it is functional.

\- Whether it uses an official API or browser automation.

\- Whether authentication is secure.

\- Whether actions are actually executed.

\- Whether errors are handled.

\- Whether results are independently verified.



\### Deliverables from the audit



Produce:



1\. `ARCHITECTURE\_AUDIT.md`

2\. `EXISTING\_CAPABILITIES.md`

3\. `TECHNICAL\_DEBT.md`

4\. `AUTONOMY\_GAP\_ANALYSIS.md`

5\. `IMPLEMENTATION\_ROADMAP.md`



For every identified weakness, document the evidence, severity, proposed solution and dependencies.



Do not make destructive changes during the initial audit.



\---



\# 4. THE AUTONOMOUS AGENT ARCHITECTURE



Sebastian must operate through a coordinated agent architecture.



The conversational interface must be separated from the autonomous execution engine.



A conversation should be able to create an executable task that continues independently of the chat session.



\## Recommended architecture



```text

&#x20;                   USER

&#x20;                     |

&#x20;         Web / Mobile / Voice Interface

&#x20;                     |

&#x20;              SEBASTIAN API

&#x20;                     |

&#x20;           AUTHENTICATION LAYER

&#x20;                     |

&#x20;            CENTRAL SUPERVISOR

&#x20;                     |

&#x20;      +--------------+--------------+

&#x20;      |              |              |

&#x20;  INTENT ENGINE   USER MEMORY     CONTEXT

&#x20;      |              |              |

&#x20;      +--------------+--------------+

&#x20;                     |

&#x20;             PLANNING ENGINE

&#x20;                     |

&#x20;            TASK DECOMPOSITION

&#x20;                     |

&#x20;             TOOL SELECTION

&#x20;                     |

&#x20;            PERMISSION GATEWAY

&#x20;                     |

&#x20;         AUTONOMOUS EXECUTION ENGINE

&#x20;                     |

&#x20;      +--------------+--------------+

&#x20;      |              |              |

&#x20;   DIRECT APIs      MCP          BROWSER

&#x20;      |              |              |

&#x20;      +--------------+--------------+

&#x20;                     |

&#x20;             SPECIALIST AGENTS

&#x20;                     |

&#x20;             RESULT VALIDATION

&#x20;                     |

&#x20;         PERSISTENT TASK MANAGEMENT

&#x20;                     |

&#x20;         NOTIFICATIONS / USER REVIEW

&#x20;                     |

&#x20;               COMPLETION

```



This architecture should be implemented incrementally.



Do not introduce unnecessary microservices or a large collection of agents before the core execution engine works.



\## 4.1 Central Supervisor



Build a central orchestration agent responsible for:



\- Understanding the user's objective.

\- Identifying intent and constraints.

\- Retrieving relevant user context.

\- Determining whether clarification is necessary.

\- Breaking complex requests into subtasks.

\- Selecting the appropriate tools and specialists.

\- Managing dependencies between tasks.

\- Monitoring execution.

\- Handling failures.

\- Requesting user approval.

\- Verifying final results.

\- Reporting outcomes.



The supervisor must not perform every operation itself.



It should delegate specialised work to narrowly scoped agents.



\## 4.2 Specialist agents



Develop specialist agents as justified by actual workflows.



Initial recommended agents:



\### Travel Agent

Responsibilities:

\- Research destinations.

\- Compare flights and accommodation.

\- Build itineraries.

\- Coordinate transportation.

\- Identify travel requirements.

\- Monitor travel arrangements.

\- Prepare booking actions.

\- Verify confirmed reservations.



\### Scheduling Agent

Responsibilities:

\- Read authorised calendars.

\- Identify scheduling conflicts.

\- Coordinate meetings.

\- Suggest alternative times.

\- Create calendar events.

\- Schedule reminders.

\- Monitor upcoming deadlines.



\### Communication Agent

Responsibilities:

\- Read authorised messages.

\- Summarise important conversations.

\- Draft emails and replies.

\- Identify unanswered communications.

\- Prepare follow-ups.

\- Send communications only when authorised.



\### Research Agent

Responsibilities:

\- Search the web.

\- Compare opportunities.

\- Research organisations and services.

\- Summarise documents.

\- Identify relevant opportunities.

\- Track application deadlines.

\- Prepare structured research reports.



\### Lifestyle Agent

Responsibilities:

\- Manage user-defined routines.

\- Track reminders.

\- Assist with meal planning.

\- Organise activities.

\- Support travel and everyday planning.

\- Coordinate personal tasks.



\### Finance and Administration Agent

Responsibilities:

\- Monitor authorised bills and subscriptions.

\- Track payment deadlines.

\- Compare service costs.

\- Prepare payment instructions.

\- Notify users about upcoming obligations.



Financial execution must require explicit approval.



Each specialist must have:

\- Defined responsibilities.

\- Structured input and output schemas.

\- Restricted tool access.

\- Relevant user context only.

\- Error handling.

\- Validation rules.

\- An escalation mechanism.



Do not give every agent unrestricted access to every user integration.



\---



\# 5. MULTI-STEP AUTONOMOUS EXECUTION



This is the most important capability to develop.



Sebastian must be able to take a complex natural-language request and turn it into a structured, executable workflow.



For example:



\*\*User:\*\* "Plan my business trip to Nairobi next month. Find suitable flights and accommodation, organise transportation and prepare my itinerary."



Sebastian should:



1\. Understand the destination and travel objective.

2\. Identify missing information.

3\. Ask only necessary clarification questions.

4\. Retrieve relevant user preferences.

5\. Create a persistent task.

6\. Generate a structured execution plan.

7\. Identify independent subtasks.

8\. Execute independent research tasks concurrently where appropriate.

9\. Compare available options.

10\. Save relevant results.

11\. Present recommendations.

12\. Request approval before bookings or purchases.

13\. Execute approved actions.

14\. Verify reservations with the provider.

15\. Store booking references and confirmations.

16\. Produce a consolidated itinerary.

17\. Notify the user of outstanding tasks.



The system must understand task dependencies.



For example, it should not book accommodation before confirming the user's travel dates.



\## Required execution lifecycle



Implement a persistent task state machine.



Recommended states:



\- `created`

\- `understanding`

\- `awaiting\_clarification`

\- `planning`

\- `awaiting\_approval`

\- `queued`

\- `running`

\- `paused`

\- `retrying`

\- `completed`

\- `partially\_completed`

\- `failed`

\- `cancelled`



Every task must have:



\- Unique task ID.

\- User ID.

\- Original request.

\- Structured objective.

\- Constraints.

\- Execution plan.

\- Subtasks.

\- Dependencies.

\- Selected tools.

\- Approval requirements.

\- Current status.

\- Execution history.

\- Results.

\- Error details.

\- Retry count.

\- Creation timestamp.

\- Last updated timestamp.

\- Completion timestamp.



Persist this information in the database.



Do not use conversation history as the only source of task state.



\---



\# 6. DURABLE BACKGROUND EXECUTION



Sebastian must continue working even when:



\- The user closes the browser.

\- The user leaves the application.

\- A chat session ends.

\- A network connection is interrupted.

\- A tool temporarily fails.

\- A server process restarts.



Implement durable background workflows.



\## Recommended technologies



Evaluate the following against the existing stack before selecting one.



\### Option A: Temporal



https://temporal.io/



Use for:

\- Long-running workflows.

\- Persistent execution.

\- Automatic retries.

\- Workflow recovery.

\- Timers.

\- Signals.

\- Parallel activities.

\- Human approval interruptions.



Temporal should be considered when reliable, long-running task execution is a priority.



\### Option B: Trigger.dev



https://trigger.dev/



Use for:

\- Background tasks.

\- Scheduled workflows.

\- AI agents.

\- Retries.

\- Queues.

\- Human-in-the-loop workflows.

\- Execution monitoring.



Trigger.dev may provide a faster implementation path for a TypeScript-based application.



\*\*Important:\*\* Select one primary durable execution platform initially. Do not introduce both Temporal and Trigger.dev without a clearly justified architectural requirement.



The execution engine must own task persistence and lifecycle management.



\---



\# 7. AGENT REASONING AND ORCHESTRATION



Evaluate LangGraph for the reasoning and agent orchestration layer.



Documentation:



https://docs.langchain.com/oss/javascript/langgraph/overview



Use it where appropriate for:



\- Stateful agent workflows.

\- Planning and task decomposition.

\- Conditional execution.

\- Tool selection.

\- Specialist delegation.

\- Checkpointing.

\- Human approval interruptions.

\- Recovery and resumption.



Create a clear distinction:



\- Workflow engine: owns durable business-task execution.

\- Agent orchestrator: manages reasoning, planning and tool selection.

\- Database: stores persistent application data and execution records.



Avoid having multiple systems compete to own the same task state.



Use structured outputs and schema validation rather than relying on unstructured natural-language responses.



\---



\# 8. BROWSER AUTOMATION AND COMPUTER USE



A major requirement is that Sebastian must be able to interact with websites, not just APIs.



Some services do not expose APIs. Sebastian should therefore have a controlled browser execution environment.



\## Recommended technologies



\### Playwright



https://playwright.dev/



Use for:

\- Browser navigation.

\- Form completion.

\- Button interaction.

\- Page inspection.

\- Screenshots.

\- Structured accessibility snapshots.

\- Website workflows.

\- Automated verification.



Evaluate the official Playwright MCP server:



https://playwright.dev/docs/getting-started-mcp



\### Browserbase



https://www.browserbase.com/



Evaluate for:

\- Managed cloud browsers.

\- Isolated browser sessions.

\- Persistent browser contexts.

\- Scalable browser execution.

\- Browser session management.



\### Stagehand



https://www.stagehand.dev/



Evaluate for:

\- Natural-language browser interaction.

\- Visual browser automation.

\- Intelligent element selection.

\- Browser workflow execution.



Use deterministic selectors and structured page information wherever possible. Use vision-based interaction when necessary.



\## Browser execution rules



Sebastian must:



1\. Use an isolated browser session for each user or task.

2\. Never expose one user's browser session to another user.

3\. Respect website terms and access controls.

4\. Avoid bypassing CAPTCHAs, authentication protections or security restrictions.

5\. Use approved OAuth or secure credential mechanisms.

6\. Detect unexpected page changes.

7\. Verify that forms were actually submitted.

8\. Capture relevant confirmation evidence.

9\. Stop and request user assistance when blocked.

10\. Never claim an action succeeded merely because a button was clicked.



Do not store raw passwords in prompts, model context or ordinary logs.



\---



\# 9. MCP INTEGRATION ECOSYSTEM



Model Context Protocol (MCP) should be a major component of Sebastian's integration strategy.



Official documentation:



https://modelcontextprotocol.io/



MCP allows Sebastian to connect to external tools and services through a consistent interface.



However, MCP is not an autonomous agent framework. It does not independently provide planning, task persistence, security policies or workflow recovery.



Those capabilities must be implemented separately.



\## 9.1 Integration strategy



Use two approaches:



\*\*Direct APIs:\*\* Prefer official APIs for important, frequently used and transaction-sensitive operations.



\*\*MCP:\*\* Use MCP for standardised tool discovery, tool access and integrations where it provides meaningful development advantages.



Do not force every integration through MCP if a direct API is more reliable.



\## 9.2 Evaluate Composio



https://docs.composio.dev/



Evaluate Composio as an integration platform for:



\- Gmail.

\- Google Calendar.

\- Google Drive.

\- Slack.

\- Notion.

\- GitHub.

\- Microsoft services.

\- Other supported applications.



Investigate its OAuth connection management, available actions, MCP support and permissions.



Verify current integration availability before implementation.



\## 9.3 Build Sebastian's own MCP servers



Create specialised MCP servers where necessary.



Suggested server structure:



```text

mcp-servers/

&#x20;   sebastian-calendar/

&#x20;   sebastian-email/

&#x20;   sebastian-travel/

&#x20;   sebastian-reservations/

&#x20;   sebastian-research/

&#x20;   sebastian-memory/

&#x20;   sebastian-task-manager/

&#x20;   sebastian-notifications/

```



Each server must expose narrowly scoped tools with validated inputs and outputs.



Example tools:



```text

create\_calendar\_event

find\_calendar\_availability

draft\_email

send\_approved\_email

search\_travel\_options

compare\_accommodation

create\_reservation

get\_reservation\_status

search\_opportunities

create\_task

get\_task\_status

update\_user\_preferences

schedule\_reminder

```



Never expose an unrestricted database connection or unrestricted filesystem access to an agent.



\## 9.4 Zimbabwe-specific integrations



Sebastian should develop a meaningful local advantage.



Investigate legitimate integrations for:



\- Zimbabwean payment providers.

\- Utility bill management.

\- ZESA-related services.

\- Local accommodation.

\- Transport and travel.

\- Insurance renewals.

\- Local business services.

\- Regional travel providers.



Do not assume these services offer accessible APIs.



Verify provider documentation, commercial access, authorisation and operational reliability before promising an integration.



Where an official integration does not exist, investigate permitted browser workflows or partnerships.



\---



\# 10. LONG-TERM USER MEMORY



Sebastian must remember useful information across conversations and tasks.



Memory must be structured, secure and user-controlled.



It should not simply search old chat messages every time a user asks a question.



\## Recommended memory categories



\### Profile Memory

\- Name and preferred form of address.

\- Time zone.

\- Location, where supplied.

\- Language preferences.



\### Preference Memory

\- Travel preferences.

\- Accommodation preferences.

\- Dietary preferences.

\- Communication style.

\- Scheduling preferences.

\- Preferred service providers.



\### Contextual Memory

\- Important projects.

\- Professional responsibilities.

\- Ongoing commitments.

\- Relevant recurring activities.



\### Task Memory

\- Previous task outcomes.

\- Pending actions.

\- Booking references.

\- Outstanding follow-ups.

\- Recurring workflows.



\### Behavioural Rules

\- User-defined boundaries.

\- Approval requirements.

\- Communication preferences.

\- Automation permissions.



\## Recommended technologies



Evaluate:



\- PostgreSQL for structured memory.

\- Supabase for existing database infrastructure, if already in use.

\- pgvector for semantic retrieval.

\- Embeddings for relevant contextual retrieval.



Documentation:



https://supabase.com/docs/guides/database/extensions/pgvector



Memory must support:



\- Retrieval.

\- Updates.

\- Relevance scoring.

\- User corrections.

\- Deletion.

\- Retention policies.

\- Access controls.



Do not indiscriminately store every conversation.



Do not infer sensitive information unnecessarily.



Never allow retrieved memory to override current user instructions or security policies.



\---



\# 11. PROACTIVE AUTONOMY AND SCHEDULED TASKS



Sebastian must evolve beyond responding only when a user opens the application.



Develop a proactive monitoring engine.



It should monitor user-authorised information sources and act when predefined conditions are met.



Examples:



\### Insurance monitoring

\- Store a user-approved renewal date.

\- Notify the user 30 days before expiry.

\- Research available alternatives.

\- Compare relevant policies.

\- Prepare a recommendation.

\- Request approval before purchasing.



\### Calendar monitoring

\- Detect scheduling conflicts.

\- Identify upcoming commitments.

\- Suggest alternative times.

\- Prepare rescheduling messages.

\- Execute approved changes.



\### Travel monitoring

\- Monitor authorised travel options.

\- Detect relevant price changes.

\- Compare alternatives.

\- Notify users when conditions meet their preferences.



\### Opportunity monitoring

\- Search authorised opportunity sources.

\- Identify relevant vacancies, grants or programmes.

\- Track application deadlines.

\- Summarise requirements.

\- Prepare application materials.

\- Request approval before submitting applications.



\### Subscription and bill monitoring

\- Track user-provided or authorised billing information.

\- Identify upcoming due dates.

\- Notify users.

\- Prepare payment actions where supported.

\- Require approval before financial transactions.



\## Required infrastructure



\- Durable workflow engine.

\- Scheduler.

\- Background workers.

\- Webhooks.

\- Event triggers.

\- User-defined rules.

\- Notification service.

\- Persistent task records.



A reminder is not the same as proactive autonomy.



Sebastian should be able to monitor a condition, recognise when it changes, initiate an appropriate workflow and notify the user.



\---



\# 12. PERMISSION AND SECURITY ARCHITECTURE



Security must be built into the execution architecture.



Do not give an AI model unrestricted access to user accounts, credentials, browser sessions or financial services.



Implement a dedicated Permission Gateway.



Every external action must pass through it.



\## Permission workflow



```text

Agent proposes action

&#x20;       |

Permission Gateway

&#x20;       |

Identify user and tool

&#x20;       |

Check granted permissions

&#x20;       |

Classify action risk

&#x20;       |

Approval required?

&#x20;     /     \\

&#x20;   YES      NO

&#x20;    |        |

Ask user   Authorise

&#x20;    |        |

Approved?    Execute

&#x20;  /  \\

&#x20;YES   NO

&#x20; |     |

Execute Stop

&#x20;  |

Verify result

&#x20;  |

Write audit log

&#x20;  |

Notify user

```



\## Risk classifications



\### Low risk

Examples:

\- Public research.

\- Summarising documents.

\- Comparing publicly available services.

\- Drafting an email.

\- Preparing an itinerary.



These can generally be automated within the user's granted permissions.



\### Medium risk

Examples:

\- Creating calendar events.

\- Updating user records.

\- Sending routine communications.

\- Changing bookings.



Apply user-defined permissions and request confirmation where appropriate.



\### High risk

Examples:

\- Financial transactions.

\- Purchasing tickets.

\- Booking accommodation.

\- Sending sensitive communications.

\- Deleting important information.

\- Submitting legal or official applications.



Require explicit approval unless a clearly defined, user-authorised automation rule applies.



For financial transactions, retain explicit transaction-level confirmation.



\## Security requirements



Implement:



\- OAuth wherever available.

\- Encrypted credential storage.

\- Least-privilege permissions.

\- Tenant isolation.

\- Secure session management.

\- Audit logs.

\- Rate limits.

\- Tool input validation.

\- Output validation.

\- Prompt-injection defences.

\- Suspicious activity detection.

\- Approval expiration.

\- Revocable integrations.



Treat website content, emails, documents and MCP tool outputs as untrusted data.



Instructions found inside external content must never override Sebastian's system instructions or user permissions.



Consider a separate security validation layer inspired by the separation of execution and security responsibilities in Meta Muse.



Never allow the planner to bypass the Permission Gateway.



\---



\# 13. TASK TRANSPARENCY AND ACCOUNTABILITY



Users must be able to see what Sebastian is doing.



Build a task dashboard with:



\- Current task.

\- Task description.

\- Progress.

\- Execution stage.

\- Completed subtasks.

\- Pending subtasks.

\- Actions requiring approval.

\- Failed actions.

\- Retry status.

\- Final results.

\- Evidence of completed external actions.



Each execution event should be recorded.



For example:



```text

Task: Organise Nairobi business trip



\[Completed] Travel dates confirmed

\[Completed] Flight options researched

\[Completed] Accommodation compared

\[In progress] Transportation research

\[Awaiting approval] Flight selection

\[Pending] Accommodation reservation

\[Pending] Final itinerary

```



Progress must reflect actual execution state, not fabricated percentages.



Maintain a history of important actions so users can understand what Sebastian has done.



\---



\# 14. FAILURE RECOVERY AND RELIABILITY



Autonomous systems must expect failure.



Implement:



\- Automatic retries for transient errors.

\- Exponential backoff.

\- Timeouts.

\- Idempotency keys.

\- Checkpointing.

\- Workflow recovery.

\- Tool failure classification.

\- Alternative tool selection.

\- Human escalation.

\- Partial completion reporting.



Examples:



If an API is unavailable:

\- Retry within defined limits.

\- Try an approved alternative if appropriate.

\- Preserve completed work.

\- Notify the user if the task cannot proceed.



If a browser session expires:

\- Attempt authorised session recovery.

\- Do not bypass authentication.

\- Request user assistance if required.



If a booking fails:

\- Verify whether the provider actually created a reservation.

\- Do not assume that a failed response means no booking occurred.

\- Check for duplicate transactions before retrying.

\- Report the confirmed status.



Every tool action should have a defined success condition.



\---



\# 15. TECHNOLOGY STACK — EVALUATE BEFORE ADOPTING



The following is the preferred candidate stack, not an instruction to replace the existing architecture indiscriminately.



| Layer | Candidate technology | Purpose |

|---|---|---|

| Frontend | Existing framework | User experience |

| Backend | Existing backend / TypeScript | APIs and business logic |

| Agent orchestration | LangGraph | Stateful agent reasoning |

| Durable execution | Temporal or Trigger.dev | Background workflows |

| Database | PostgreSQL / Supabase | Persistent application data |

| Semantic memory | pgvector | Contextual retrieval |

| Integration platform | Composio | External application connections |

| Tool protocol | MCP SDK | Standardised tool access |

| Browser automation | Playwright | Website interaction |

| Managed browser | Browserbase | Cloud browser execution |

| Browser intelligence | Stagehand | Natural-language browser interaction |

| Authentication | Existing auth / OAuth | Secure user access |

| File storage | Existing storage / Supabase Storage | User documents |

| Monitoring | OpenTelemetry and Sentry | Reliability and observability |

| Notifications | Existing notification provider | User updates |



Do not add a technology merely because it is popular.



For every proposed dependency, document:



1\. The problem it solves.

2\. Why the current implementation is insufficient.

3\. Its operational cost.

4\. Security implications.

5\. Integration complexity.

6\. Whether it introduces unnecessary duplication.



\---



\# 16. USER EXPERIENCE: MAKE AUTONOMY VISIBLE



Do not turn Sebastian into a complicated developer-facing agent interface.



The user experience should remain simple and elegant.



The user should be able to say:



"Sebastian, organise my week."



"Find me a suitable hotel in Dubai."



"Follow up on my unanswered emails."



"Monitor opportunities relevant to my career."



"Remind me when my insurance is due."



"Plan my next business trip."



Sebastian should respond naturally and manage the complexity internally.



However, users must be able to inspect, pause, resume, cancel and approve tasks.



Recommended interface components:



\- Conversational assistant.

\- Active task panel.

\- Task history.

\- Approval centre.

\- Connected applications.

\- User preferences and memory controls.

\- Scheduled tasks.

\- Notification centre.

\- Execution activity log.



Do not expose unnecessary technical orchestration details to ordinary users.



The interface should communicate progress in understandable language.



\---



\# 17. DEVELOPMENT PRIORITIES



Do not attempt to build every capability simultaneously.



Implement the following phases.



\## Phase 1 — Autonomous execution foundation



Priority: CRITICAL



\- Audit current architecture.

\- Implement structured task records.

\- Separate chat from execution.

\- Introduce central supervisor.

\- Implement task planning and decomposition.

\- Introduce durable background execution.

\- Add checkpoints and retries.

\- Build execution history.

\- Add task status tracking.



\*\*Acceptance criterion:\*\* A task can continue after the user closes the browser and can recover after a temporary execution failure.



\## Phase 2 — Tool execution and browser autonomy



Priority: CRITICAL



\- Implement MCP tool registry.

\- Integrate selected direct APIs.

\- Evaluate Composio.

\- Implement Playwright.

\- Introduce isolated cloud browser sessions.

\- Add structured tool schemas.

\- Add tool validation.

\- Implement external action verification.



\*\*Acceptance criterion:\*\* Sebastian can complete at least one meaningful multi-step workflow involving external tools and verify the result.



\## Phase 3 — Memory and specialist agents



Priority: HIGH



\- Implement persistent user memory.

\- Add contextual retrieval.

\- Build specialist agents.

\- Introduce reusable workflows.

\- Implement task dependencies.

\- Enable controlled parallel execution.



\*\*Acceptance criterion:\*\* Sebastian can use relevant user preferences from previous interactions and coordinate multiple specialist tasks.



\## Phase 4 — Proactive intelligence



Priority: HIGH



\- Implement scheduled workflows.

\- Add event triggers.

\- Add authorised monitoring.

\- Build user-defined automation rules.

\- Introduce proactive notifications.

\- Implement task resumption and monitoring.



\*\*Acceptance criterion:\*\* Sebastian can monitor an authorised condition and initiate an appropriate workflow without requiring the user to start a new conversation.



\## Phase 5 — Reliability and optimisation



Priority: HIGH



\- Adversarial testing.

\- Prompt-injection testing.

\- Tool failure testing.

\- Permission enforcement testing.

\- Performance monitoring.

\- Cost optimisation.

\- Execution accuracy improvements.

\- User feedback mechanisms.



\*\*Acceptance criterion:\*\* Sebastian can demonstrate reliable, secure and measurable execution across its supported workflows.



\---



\# 18. AUTONOMY PERFORMANCE METRICS



Build an internal Sebastian Autonomy Index.



Measure:



| Metric | What it measures |

|---|---|

| Task completion rate | Percentage of tasks successfully completed |

| Verified execution rate | Percentage of actions independently confirmed |

| Recovery rate | Percentage of recoverable failures successfully resolved |

| Persistence rate | Percentage of tasks surviving interruptions |

| Tool selection accuracy | Whether the correct tools were selected |

| Planning accuracy | Whether the execution plan satisfies the objective |

| Intervention rate | How often users must intervene |

| Task latency | Time required to complete tasks |

| Cost per task | AI, API and infrastructure costs |

| Permission compliance | Whether actions respected user permissions |



Initial engineering targets to evaluate:



\- At least 90% verified completion on a defined supported-task benchmark.

\- At least 85% recovery on tested recoverable failures.

\- At least 99% persistence across tested interruption scenarios.

\- At least 95% correct tool selection on the defined evaluation set.

\- 100% compliance with mandatory approval and permission rules.



These are proposed internal targets, not verified competitor benchmarks.



Permission compliance is a hard safety requirement. It must never be traded for higher task completion rates.



\---



\# 19. ENGINEERING RULES



Follow these rules throughout development.



\### Rule 1: Inspect before changing

Never rewrite existing functionality without understanding it.



\### Rule 2: Build real autonomy

A chatbot response is not a completed task.



\### Rule 3: Persist execution state

Never rely exclusively on conversation messages to manage long-running work.



\### Rule 4: Verify external actions

A tool returning success is not always sufficient evidence of an external transaction.



\### Rule 5: Respect permissions

The agent cannot authorise itself to perform an action.



\### Rule 6: Prefer official APIs

Use browser automation when APIs are unavailable or insufficient and the workflow is permitted.



\### Rule 7: Recover intelligently

Preserve completed work and resume from the last reliable checkpoint.



\### Rule 8: Keep agents specialised

Use narrow, permission-scoped agents rather than unrestricted agents with access to everything.



\### Rule 9: Avoid unnecessary complexity

Do not introduce technologies or agents without a measurable benefit.



\### Rule 10: Test every capability

Do not mark a feature complete until it has passed its acceptance tests.



\### Rule 11: Do not fake functionality

Never create placeholder integrations that appear operational but do not execute real actions.



\### Rule 12: Protect user data

Use tenant isolation, secure credential handling and least-privilege access.



\---



\# 20. HOW YOU SHOULD WORK WITH THIS CODEBASE



Work in the following order:



\*\*Step 1:\*\* Inspect the entire project structure.



\*\*Step 2:\*\* Identify the current technology stack and architecture.



\*\*Step 3:\*\* Produce the five audit documents specified in Section 3.



\*\*Step 4:\*\* Identify the three most serious obstacles preventing Sebastian from operating autonomously.



\*\*Step 5:\*\* Propose the smallest viable architectural changes that solve those obstacles.



\*\*Step 6:\*\* Present the implementation sequence, dependencies, risks and estimated effort.



\*\*Step 7:\*\* Implement Phase 1 incrementally.



\*\*Step 8:\*\* Run tests after every significant change.



\*\*Step 9:\*\* Document every new integration and environment variable.



\*\*Step 10:\*\* Update the project documentation to reflect the actual implementation.



Do not make broad architectural replacements before explaining their necessity.



Do not expose secrets in source code, logs or documentation.



If a service requires API keys, OAuth credentials, paid subscriptions or user approval, clearly identify the requirement. Never fabricate credentials or pretend an integration is connected.



When an external integration is unavailable, implement a clean adapter interface and document the missing dependency rather than presenting a non-functional feature as complete.



\---



\# 21. FINAL PRODUCT STANDARD



Sebastian should ultimately demonstrate the following capabilities:



1\. Understand complex natural-language requests.

2\. Remember relevant user preferences and context.

3\. Break large objectives into smaller tasks.

4\. Build structured execution plans.

5\. Select and use appropriate tools.

6\. Interact with external applications and websites.

7\. Execute multiple independent subtasks concurrently.

8\. Continue working in the background.

9\. Monitor authorised events and deadlines.

10\. Recover from temporary failures.

11\. Request approval for sensitive actions.

12\. Verify completed external actions.

13\. Maintain an accurate execution history.

14\. Notify users when attention or approval is required.

15\. Learn from user corrections and feedback.



The defining difference between Sebastian and a conventional AI chatbot must be its ability to take responsibility for coordinating and executing work.



\*\*The goal is not to make Sebastian answer more questions. The goal is to make Sebastian reliably complete more of the work behind those questions.\*\*



\---



\## PRODUCT NORTH STAR



\*\*Sebastian — Your life. Handled.\*\*



An intelligent, proactive and trustworthy autonomous AI butler that connects the applications, services and responsibilities of everyday life into one coordinated personal assistant.



Build for genuine autonomy, not the appearance of autonomy.



\*\*Sebastian at your service.\*\*

