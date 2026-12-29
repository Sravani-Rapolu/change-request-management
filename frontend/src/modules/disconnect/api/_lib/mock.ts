import { readFile } from 'node:fs/promises'
import path from 'node:path'

async function readMockJson<T>(fileName: string): Promise<T> {
  const filePath = path.join(process.cwd(), 'public', 'mock', fileName)
  const raw = await readFile(filePath, 'utf8')
  return JSON.parse(raw) as T
}

export async function getApprovalQueueMock() {
  return readMockJson<{ approval_queue: unknown[] }>('approval-queue.json')
}

export async function getExceptionQueueMock() {
  return readMockJson<{ exception_queue: unknown[] }>('exception-queue.json')
}

export async function getCompletedTicketsMock() {
  return readMockJson<{ completed_tickets: unknown[] }>('completed-queue.json')
}

export async function getTicketDetailsMock() {
  return readMockJson<Record<string, unknown>>('ticket_details.json')
}

export async function getValidationNotTriggeredQueueMock() {
  return readMockJson<{ validation_not_triggered_queue: unknown[] }>(
    'validation-not-triggered-queue.json'
  )
}

export async function getStatusCountsMock() {
  const [approval, exception, completed] = await Promise.all([
    getApprovalQueueMock(),
    getExceptionQueueMock(),
    getCompletedTicketsMock(),
  ])

  const awaitingApproval = approval?.approval_queue?.length ?? 0
  const exceptionCount = exception?.exception_queue?.length ?? 0
  const completedCount = completed?.completed_tickets?.length ?? 0

  // Match the UI expectation: array of single-key objects.
  return [
    { awaiting_approval: awaitingApproval },
    { exception: exceptionCount },
    { completed: completedCount },
  ]
}
