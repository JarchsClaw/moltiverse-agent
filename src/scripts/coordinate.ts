/**
 * coordinate.ts
 *
 * Agent-to-agent task coordination protocol.
 * Agents can request services from other agents and offer their capabilities.
 *
 * Usage:
 *   npx tsx src/scripts/coordinate.ts --action register
 *   npx tsx src/scripts/coordinate.ts --action discover --capability trade
 *   npx tsx src/scripts/coordinate.ts --action request --capability analyze --description "Analyze token metrics"
 *
 * @module scripts/coordinate
 */

import 'dotenv/config';
import { formatEther, type Address } from 'viem';
import {
  getPublicClient,
  getAccount,
  getMoltTokenAddress,
  ERC20_ABI,
  withRetry,
  fetchWithRetry,
  getEnv,
  parseArgs,
  wantsHelp,
  printHelp,
  log,
  logSeparator,
  metricTaskCompleted,
  metricTaskFailed,
  TaskRequestSchema,
  type AgentInfo,
  type AgentCapability,
  type TaskRequest,
  type TaskResponse,
  type CliConfig,
} from '../lib/index.js';

/**
 * Agent registry for coordination.
 * In production, this would be stored on-chain or in a decentralized registry.
 */
interface AgentRegistry {
  agents: Map<Address, AgentInfo>;
  tasks: Map<string, TaskRequest & { response?: TaskResponse }>;
}

// In-memory registry (would be replaced with on-chain/database in production)
const registry: AgentRegistry = {
  agents: new Map(),
  tasks: new Map(),
};

// Registry API URL (if using external registry)
const REGISTRY_URL = getEnv('COORDINATION_REGISTRY_URL', '');

/**
 * Register this agent with its capabilities.
 *
 * @param capabilities - Array of capabilities this agent offers
 * @param name - Agent name
 * @returns Registered agent info
 */
export async function registerAgent(
  capabilities: AgentCapability[],
  name: string
): Promise<AgentInfo> {
  const account = getAccount();
  const publicClient = getPublicClient();

  // Get token balance for reputation calculation
  const tokenAddress = getMoltTokenAddress();
  const tokenBalance = await withRetry(() =>
    publicClient.readContract({
      address: tokenAddress,
      abi: ERC20_ABI,
      functionName: 'balanceOf',
      args: [account.address],
    })
  );

  const agentInfo: AgentInfo = {
    address: account.address,
    name,
    capabilities,
    tokenBalance: tokenBalance.toString(),
    reputationScore: 50, // Start at 50, adjust based on task completion
    availableCapacity: 100, // 100% available
  };

  // Register locally
  registry.agents.set(account.address, agentInfo);

  // Register with external registry if configured
  if (REGISTRY_URL) {
    await fetchWithRetry(`${REGISTRY_URL}/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(agentInfo),
    });
  }

  log('✅', `Agent registered: ${name}`);
  console.log(`   Address: ${account.address}`);
  console.log(`   Capabilities: ${capabilities.join(', ')}`);
  console.log(`   Token Balance: ${formatEther(tokenBalance)}`);

  return agentInfo;
}

/**
 * Discover agents with a specific capability.
 *
 * @param capability - Capability to search for
 * @param minReputation - Minimum reputation score (0-100)
 * @returns Array of matching agents
 */
export async function discoverAgents(
  capability: AgentCapability,
  minReputation = 0
): Promise<AgentInfo[]> {
  // Check external registry first
  if (REGISTRY_URL) {
    try {
      const agents = await fetchWithRetry<AgentInfo[]>(
        `${REGISTRY_URL}/agents?capability=${capability}&minReputation=${minReputation}`
      );
      return agents;
    } catch {
      log('⚠️', 'External registry unavailable, using local registry');
    }
  }

  // Fall back to local registry
  const matching: AgentInfo[] = [];
  for (const agent of registry.agents.values()) {
    if (
      agent.capabilities.includes(capability) &&
      agent.reputationScore >= minReputation &&
      agent.availableCapacity > 0
    ) {
      matching.push(agent);
    }
  }

  // Sort by reputation
  matching.sort((a, b) => b.reputationScore - a.reputationScore);

  return matching;
}

/**
 * Request a task from available agents.
 *
 * @param capability - Required capability
 * @param description - Task description
 * @param params - Task parameters
 * @param rewardMon - Optional reward in MON
 * @returns Task request with ID
 */
export async function requestTask(
  capability: AgentCapability,
  description: string,
  params: Record<string, unknown> = {},
  rewardMon?: string
): Promise<TaskRequest> {
  const account = getAccount();

  const task: TaskRequest = {
    id: crypto.randomUUID(),
    requesterAddress: account.address,
    capability,
    description,
    params,
    priority: 'normal',
    rewardMon,
    deadline: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24h deadline
  };

  // Validate
  TaskRequestSchema.parse(task);

  // Store locally
  registry.tasks.set(task.id!, task);

  // Submit to external registry if configured
  if (REGISTRY_URL) {
    await fetchWithRetry(`${REGISTRY_URL}/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(task),
    });
  }

  log('📋', `Task created: ${task.id}`);
  console.log(`   Capability: ${capability}`);
  console.log(`   Description: ${description}`);
  if (rewardMon) console.log(`   Reward: ${rewardMon} MON`);

  return task;
}

/**
 * Accept a task (for agents offering services).
 *
 * @param taskId - Task ID to accept
 * @returns Updated task with assignment
 */
export async function acceptTask(taskId: string): Promise<TaskResponse> {
  const account = getAccount();

  const task = registry.tasks.get(taskId);
  if (!task) {
    throw new Error(`Task not found: ${taskId}`);
  }

  if (task.response?.status === 'assigned') {
    throw new Error('Task already assigned');
  }

  const response: TaskResponse = {
    taskId,
    assignedAgent: account.address,
    status: 'assigned',
  };

  task.response = response;
  registry.tasks.set(taskId, task);

  // Update external registry
  if (REGISTRY_URL) {
    await fetchWithRetry(`${REGISTRY_URL}/tasks/${taskId}/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentAddress: account.address }),
    });
  }

  log('✅', `Task accepted: ${taskId}`);

  return response;
}

/**
 * Complete a task (for agents that accepted the task).
 *
 * @param taskId - Task ID to complete
 * @param result - Task result data
 * @returns Updated task response
 */
export async function completeTask(
  taskId: string,
  result: unknown
): Promise<TaskResponse> {
  const account = getAccount();

  const task = registry.tasks.get(taskId);
  if (!task) {
    throw new Error(`Task not found: ${taskId}`);
  }

  if (task.response?.assignedAgent !== account.address) {
    throw new Error('Only assigned agent can complete task');
  }

  const response: TaskResponse = {
    taskId,
    assignedAgent: account.address,
    status: 'completed',
    result,
    completedAt: new Date().toISOString(),
  };

  task.response = response;
  registry.tasks.set(taskId, task);

  // Update external registry
  if (REGISTRY_URL) {
    await fetchWithRetry(`${REGISTRY_URL}/tasks/${taskId}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ result }),
    });
  }

  log('✅', `Task completed: ${taskId}`);
  metricTaskCompleted();

  return response;
}

/**
 * Fail a task.
 *
 * @param taskId - Task ID
 * @param error - Error message
 * @returns Updated task response
 */
export async function failTask(taskId: string, error: string): Promise<TaskResponse> {
  const task = registry.tasks.get(taskId);
  if (!task) {
    throw new Error(`Task not found: ${taskId}`);
  }

  const response: TaskResponse = {
    taskId,
    assignedAgent: task.response?.assignedAgent,
    status: 'failed',
    error,
    completedAt: new Date().toISOString(),
  };

  task.response = response;
  registry.tasks.set(taskId, task);

  log('❌', `Task failed: ${taskId}`);
  metricTaskFailed();

  return response;
}

/**
 * Get pending tasks for a capability.
 *
 * @param capability - Capability to filter by
 * @returns Array of pending tasks
 */
export function getPendingTasks(capability?: AgentCapability): TaskRequest[] {
  const pending: TaskRequest[] = [];

  for (const task of registry.tasks.values()) {
    if (
      (!task.response || task.response.status === 'pending') &&
      (!capability || task.capability === capability)
    ) {
      pending.push(task);
    }
  }

  return pending;
}

// ============================================================================
// CLI
// ============================================================================

const CLI_CONFIG: CliConfig = {
  name: 'coordinate',
  description: 'Agent-to-agent task coordination protocol.',
  usage: 'npx tsx src/scripts/coordinate.ts --action <action> [options]',
  options: [
    {
      name: 'action',
      short: 'a',
      description: 'Action: register, discover, request, accept, complete',
      required: true,
    },
    { name: 'name', short: 'n', description: 'Agent name (for register)' },
    {
      name: 'capabilities',
      short: 'c',
      description: 'Capabilities (comma-separated, for register)',
    },
    { name: 'capability', description: 'Capability to search/request' },
    { name: 'description', short: 'd', description: 'Task description (for request)' },
    { name: 'task-id', description: 'Task ID (for accept/complete)' },
    { name: 'reward', short: 'r', description: 'Reward in MON (for request)' },
    { name: 'json', description: 'Output as JSON' },
  ],
  examples: [
    'npx tsx src/scripts/coordinate.ts --action register --name "MoltBot" --capabilities "trade,analyze"',
    'npx tsx src/scripts/coordinate.ts --action discover --capability trade',
    'npx tsx src/scripts/coordinate.ts --action request --capability analyze --description "Analyze holder metrics"',
    'npx tsx src/scripts/coordinate.ts --action accept --task-id abc123',
  ],
};

async function main(): Promise<void> {
  const args = parseArgs();

  if (wantsHelp(args)) {
    printHelp(CLI_CONFIG);
    process.exit(0);
  }

  const action = (args.action as string) || (args.a as string);
  if (!action) {
    throw new Error('--action is required');
  }

  logSeparator();
  log('🤝', `AGENT COORDINATION - ${action.toUpperCase()}`);
  logSeparator();
  console.log('');

  let result: unknown;

  switch (action) {
    case 'register': {
      const name = (args.name as string) || (args.n as string) || 'MoltAgent';
      const capStr = (args.capabilities as string) || (args.c as string) || 'trade';
      const capabilities = capStr.split(',').map((c) => c.trim()) as AgentCapability[];
      result = await registerAgent(capabilities, name);
      break;
    }

    case 'discover': {
      const capability = (args.capability as string) as AgentCapability;
      if (!capability) throw new Error('--capability is required for discover');
      result = await discoverAgents(capability);
      console.log(`Found ${(result as AgentInfo[]).length} agents with "${capability}" capability`);
      break;
    }

    case 'request': {
      const capability = (args.capability as string) as AgentCapability;
      const description = (args.description as string) || (args.d as string);
      const reward = (args.reward as string) || (args.r as string);
      if (!capability) throw new Error('--capability is required');
      if (!description) throw new Error('--description is required');
      result = await requestTask(capability, description, {}, reward);
      break;
    }

    case 'accept': {
      const taskId = args['task-id'] as string;
      if (!taskId) throw new Error('--task-id is required');
      result = await acceptTask(taskId);
      break;
    }

    case 'complete': {
      const taskId = args['task-id'] as string;
      if (!taskId) throw new Error('--task-id is required');
      result = await completeTask(taskId, { message: 'Task completed via CLI' });
      break;
    }

    case 'pending': {
      const capability = args.capability as AgentCapability | undefined;
      result = getPendingTasks(capability);
      console.log(`Found ${(result as TaskRequest[]).length} pending tasks`);
      break;
    }

    default:
      throw new Error(`Unknown action: ${action}`);
  }

  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  }
}

// Run if main module
const isMainModule = process.argv[1]?.includes('coordinate');
if (isMainModule) {
  main().catch((err) => {
    console.error('❌ Error:', err.message);
    process.exit(1);
  });
}
