import { router } from './procedures.js';
import { authRouter } from './routers/auth.js';
import { feedbackRouter } from './routers/feedback.js';
import { interpersonalRouter } from './routers/interpersonal.js';
import { invitationRouter } from './routers/invitation.js';
import { observationRouter } from './routers/observation.js';
import { practiceRouter } from './routers/practice.js';
import { scenarioRouter } from './routers/scenario.js';
import { sessionRouter } from './routers/session.js';
import { studyRouter } from './routers/study.js';
import { telemetryRouter } from './routers/telemetry.js';
import { userRouter } from './routers/user.js';

export const appRouter = router({
  auth: authRouter,
  feedback: feedbackRouter,
  interpersonal: interpersonalRouter,
  invitation: invitationRouter,
  observation: observationRouter,
  practice: practiceRouter,
  scenario: scenarioRouter,
  session: sessionRouter,
  study: studyRouter,
  telemetry: telemetryRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;
