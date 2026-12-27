import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileJson, ShieldCheck, Upload } from 'lucide-react'
import { apiFetch } from '../services/api'

const SAMPLE_JSON = `[
  {
    "provider_id": "openai",
    "label": "OpenAI Team #1",
    "identity": "team@example.com",
    "auth_method": "api_key",
    "secret": "sk-REPLACE_WITH_REAL_KEY"
  }
]`

const SAMPLE_CSV = `provider_id,label,identity,auth_method,secret
gemini,Gemini Flash Key,dev@example.com,api_key,AIza-REPLACE_WITH_REAL_KEY`

export default function ImportPage() {
  const queryClient = useQueryClient()
  const [format, setFormat] = useState<'json' | 'csv'>('json')
  const [content, setContent] = useState(SAMPLE_JSON)
  const [result, setResult] = useState<{ imported_count: number; errors: Array<{ row: number; error: string }> } | null>(
    null
  )
  const [error, setError] = useState<string | null>(null)

  const importMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ imported_count: number; errors: Array<{ row: number; error: string }> }>('/api/accounts/import', {
        method: 'POST',
        body: JSON.stringify({ format, content }),
      }),
    onSuccess: (res) => {
      setError(null)
      setResult(res)
      queryClient.invalidateQueries({ queryKey: ['accounts'] })
    },
    onError: (err: Error) => setError(err.message),
  })

  return (
    <div className="space-y-4">
      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="panel-title">Cookie, Token & Bulk Account Import</h2>
            <p className="panel-caption">
              Import authorized API credentials or session tokens via JSON or CSV. Secrets are encrypted at rest with Fernet.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className={format === 'json' ? 'primary-btn' : 'secondary-btn'}
              onClick={() => {
                setFormat('json')
                setContent(SAMPLE_JSON)
              }}
            >
              <FileJson size={13} /> JSON Format
            </button>
            <button
              type="button"
              className={format === 'csv' ? 'primary-btn' : 'secondary-btn'}
              onClick={() => {
                setFormat('csv')
                setContent(SAMPLE_CSV)
              }}
            >
              CSV Format
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200 flex items-center gap-2">
          <ShieldCheck size={14} />
          Only import credentials and authorized sessions you own or are authorized to manage. Never bypass MFA or anti-bot controls.
        </div>

        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={11}
          className="mt-4 w-full rounded-lg border border-slate-800 bg-[#080d18] p-3 font-mono text-xs text-slate-200 outline-none focus:border-cyan-500"
        />

        {error && (
          <div className="mt-3 rounded-md border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-3 rounded-md border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200">
            Imported <b>{result.imported_count}</b> account(s) securely.
            {result.errors.length > 0 && (
              <div className="mt-1 text-amber-300">
                Skipped {result.errors.length} row(s): {result.errors.map((e) => `Row ${e.row}: ${e.error}`).join('; ')}
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="primary-btn"
            disabled={importMutation.isPending || !content.trim()}
            onClick={() => importMutation.mutate()}
          >
            <Upload size={13} /> {importMutation.isPending ? 'Encrypting & Importing...' : 'Validate & Import Accounts'}
          </button>
        </div>
      </section>
    </div>
  )
}
