export interface AiCallInput {
  systemInstruction: string;
  userPrompt: string;
  inlineBase64?: string;
  inlineMimeType?: string;
  expectJson?: boolean;
}

export interface AiCallResult {
  ok: boolean;
  text?: string;
  errorReason?: string;
}

export async function callDocumentAi(
  env: { DOC_AI_API_KEY?: string; DOC_AI_MODEL?: string; DOC_AI_ENDPOINT?: string },
  input: AiCallInput
): Promise<AiCallResult> {
  const apiKey = env.DOC_AI_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, errorReason: 'Secret DOC_AI_API_KEY não configurado no Worker.' };
  }

  const model = env.DOC_AI_MODEL?.trim() || 'gemini-2.5-flash';
  const endpoints = env.DOC_AI_ENDPOINT?.trim()
    ? [env.DOC_AI_ENDPOINT.trim()]
    : [
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        `https://aiplatform.googleapis.com/v1/publishers/google/models/${model}:generateContent`,
      ];

  const parts: Array<Record<string, unknown>> = [{ text: input.userPrompt }];
  if (input.inlineBase64 && input.inlineMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.inlineMimeType,
        data: input.inlineBase64,
      },
    });
  }

  const body: Record<string, unknown> = {
    systemInstruction: {
      parts: [{ text: input.systemInstruction }],
    },
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: input.expectJson ? 0.15 : 0.35,
      ...(input.expectJson ? { responseMimeType: 'application/json' } : {}),
    },
  };

  let lastError = 'Falha ao consultar serviço de IA.';

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        const errSnippet = (await response.text()).slice(0, 220);
        lastError = `HTTP ${response.status} do provedor de IA (${errSnippet || response.statusText})`;
        continue;
      }

      const payload = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };

      const text = payload.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim();

      if (text) {
        return { ok: true, text };
      }
      lastError = 'Resposta vazia retornada pelo provedor de IA.';
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Erro de rede ao conectar ao serviço de IA.';
    }
  }

  return { ok: false, errorReason: lastError };
}
