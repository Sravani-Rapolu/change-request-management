import { NextRequest, NextResponse } from 'next/server'

const BACKEND_BASE_URL = process.env.NEXT_PUBLIC_API_URL

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const ticketId = searchParams.get('ticket_id')

  if (!ticketId) {
    return NextResponse.json(
      { error: 'ticket_id query parameter is required' },
      { status: 400 },
    )
  }

  try {
    const backendUrl = `${BACKEND_BASE_URL}/api/dashboard/download_scrub_template?ticket_id=${encodeURIComponent(ticketId)}`

    const backendResponse = await fetch(backendUrl, {
      method: 'GET',
      headers: {
        Accept: 'text/csv, application/octet-stream, */*',
      },
    })

    if (!backendResponse.ok) {
      const errorText = await backendResponse.text().catch(() => 'Unknown error')
      return NextResponse.json(
        { error: `Failed to download scrub template: ${errorText}` },
        { status: backendResponse.status },
      )
    }

    const blob = await backendResponse.arrayBuffer()
    const contentType =
      backendResponse.headers.get('content-type') || 'application/octet-stream'
    const contentDisposition =
      backendResponse.headers.get('content-disposition') ||
      `attachment; filename="${ticketId}_scrub.csv"`

    return new NextResponse(blob, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': contentDisposition,
      },
    })
  } catch (error) {
    console.error('Error proxying scrub template download:', error)
    return NextResponse.json(
      { error: 'Internal server error while downloading scrub template' },
      { status: 500 },
    )
  }
}
