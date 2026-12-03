// Only fixed, safe messages cross the API boundary; never relay provider bodies.
export class GeminiError extends Error {}
export function geminiHttpError(status:number){
 const messages:Record<number,string>={
  400:'Gemini rejected the API key or request settings. Verify LLM_API_KEY and LLM_MODEL.',
  401:'Gemini authentication failed. Replace LLM_API_KEY with a valid key.',
  403:'Gemini access was denied. Check API key restrictions and project access.',
  404:'The configured Gemini model is unavailable. Set LLM_MODEL=gemini-3.5-flash-lite and restart or redeploy.',
  429:'Gemini free quota or rate limit was reached. Wait before retrying and try one incident instead of a batch.',
 };
 return new GeminiError(messages[status]||`Gemini is unavailable (HTTP ${status}). Retry later.`);
}
export function safeGeminiError(error:unknown){
 if(error instanceof GeminiError)return error.message;
 if(error instanceof Error&&['TimeoutError','AbortError'].includes(error.name))return 'Gemini timed out. Retry a single incident.';
 if(error instanceof TypeError)return 'Could not connect to Gemini. Check your network connection and retry.';
 return 'Gemini returned incomplete or invalid test evidence. Retry a single incident. No fixture was substituted.';
}
