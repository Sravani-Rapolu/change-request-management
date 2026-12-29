import { NextResponse } from 'next/server'
import { getValidationNotTriggeredQueueMock } from '@disconnect/api/_lib/mock'

export async function GET() {
  const data = await getValidationNotTriggeredQueueMock()
  return NextResponse.json(data)
}
