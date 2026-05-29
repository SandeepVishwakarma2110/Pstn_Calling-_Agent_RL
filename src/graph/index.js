// src/graph/index.js
import { StateGraph, END, MemorySaver } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { AgentState } from '../agents/state.js';
import { orchestratorNode } from '../agents/orchestrator.js';
import { rahulNode, priyaNode, anshNode } from '../agents/companyAgents.js';
import { checkAvailabilityTool, bookAppointmentTool } from '../tools/calendar.js';
import { sendMeetingEmailTool } from '../tools/email.js';
import logger from '../utils/logger.js';

const memory   = new MemorySaver();
const workflow = new StateGraph(AgentState);

const toolNode = new ToolNode([sendMeetingEmailTool, checkAvailabilityTool, bookAppointmentTool]);

// ── Nodes ────────────────────────────────────────────────────────────────────
workflow.addNode('orchestrator', orchestratorNode);
workflow.addNode('rahul',        rahulNode);
workflow.addNode('priya',        priyaNode);
workflow.addNode('ansh',         anshNode);
workflow.addNode('tools',        toolNode);

// ── Entry ────────────────────────────────────────────────────────────────────
workflow.addEdge('__start__', 'orchestrator');

// ── Orchestrator routing ─────────────────────────────────────────────────────
workflow.addConditionalEdges(
  'orchestrator',
  (state) => {
    logger.debug('[Graph] Route', { next: state.nextAgent });
    return state.nextAgent;
  },
  { rahul: 'rahul', priya: 'priya', ansh: 'ansh' }
);

// ── Ansh tool loop ───────────────────────────────────────────────────────────
function shouldContinue(state) {
  const last = state.messages[state.messages.length - 1];
  if (last?.tool_calls?.length > 0) {
    logger.debug('[Graph] Ansh → tools');
    return 'tools';
  }
  return END;
}

workflow.addConditionalEdges('ansh', shouldContinue, { tools: 'tools', [END]: END });
workflow.addEdge('tools', 'ansh');  // tool results loop back to ansh

// ── Terminal edges ───────────────────────────────────────────────────────────
workflow.addEdge('rahul', END);
workflow.addEdge('priya', END);

export const graph = workflow.compile({ checkpointer: memory });

logger.info('[Graph] LangGraph compiled');