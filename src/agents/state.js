import { Annotation } from '@langchain/langgraph';

export const AgentState = Annotation.Root({
  messages: Annotation({
    reducer: (x, y) => x.concat(y),
    default: () => [],
  }),
  nextAgent: Annotation({
    reducer: (_x, y) => y,
    default: () => 'orchestrator',
  }),
  userSummary: Annotation({
    reducer: (_x, y) => y,
    default: () => null,
  }),
  leadData: Annotation({
    reducer: (x, y) => ({ ...x, ...y }),
    default: () => ({ name: null, email: null, date: null, time: null }),
  }),
});