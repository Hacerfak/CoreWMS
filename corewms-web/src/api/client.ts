import axios from 'axios';
import { useAuthStore } from '@/store/useAuthStore';
import { toast } from 'sonner';

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL !== undefined
        ? import.meta.env.VITE_API_URL
        : 'http://localhost:5000',
    headers: { 'Content-Type': 'application/json' },
});

// Auxiliar para identificar respostas geradas pela borda (Cloudflare / Nginx) em vez da API .NET
const isEdgeOrCloudflareResponse = (error: any): boolean => {
    const headers = error.response?.headers || {};
    const contentType = String(headers['content-type'] || '').toLowerCase();
    const data = error.response?.data;

    if (headers['cf-mitigated']) return true;

    if (typeof data === 'string') {
        const lower = data.toLowerCase();
        return (
            lower.includes('cloudflare') ||
            lower.includes('error code: 1015') ||
            lower.includes('error code: 1020') ||
            lower.includes('rate-limited') ||
            lower.includes('attention required') ||
            lower.includes('just a moment') ||
            contentType.includes('text/html')
        );
    }

    if (data && typeof data === 'object') {
        const rawMsg = String(data.message || data.detail || data.error || '').toLowerCase();
        if (rawMsg.includes('rate-limited') || rawMsg.includes('cloudflare') || rawMsg.includes('too many requests')) {
            return true;
        }
    }

    return false;
};

// Padroniza o payload de erro para que qualquer componente leia detail/message em português
const applyFriendlyErrorMessage = (error: any, message: string) => {
    if (error.response) {
        const currentData = typeof error.response.data === 'object' && error.response.data !== null
            ? error.response.data
            : {};

        error.response.data = {
            ...currentData,
            detail: message,
            message: message,
        };
    }
    error.friendlyMessage = message;
};

// 1. Interceptor de Requisição: Injeta o Token e Empresa Atual
api.interceptors.request.use((config) => {
    const { token, companyId } = useAuthStore.getState();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    if (companyId) config.headers['X-Company-Id'] = companyId;
    return config;
});

// Controle de Fila Anti-Race Condition para Refresh Tokens
let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (error: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
    failedQueue.forEach(prom => {
        if (error) {
            prom.reject(error);
        } else {
            prom.resolve(token as string);
        }
    });
    failedQueue = [];
};

// 2. Interceptor de Resposta: Trata Cloudflare, Rate Limit (429), HTTP 403 e Renovação no HTTP 401
api.interceptors.response.use(
    (res) => res,
    async (error) => {
        const originalRequest = error.config || {};
        const status = error.response?.status;
        const isLoginRequest = Boolean(originalRequest.url?.includes('/login'));

        // A. TRATAMENTO DE RATE LIMIT (HTTP 429 - Cloudflare 1015, Nginx ou ASP.NET Core)
        if (status === 429) {
            const retryAfterHeader = error.response?.headers?.['retry-after'];
            const retrySeconds = retryAfterHeader ? parseInt(String(retryAfterHeader), 10) : NaN;

            // Se já vier em português da própria API .NET ("Muitas tentativas..."), preserva; senão traduz
            const rawApiMsg = typeof error.response?.data === 'object'
                ? (error.response.data?.detail || error.response.data?.message)
                : null;

            const isEdge429 = isEdgeOrCloudflareResponse(error) || !rawApiMsg;

            const ptMessage = !isEdge429
                ? rawApiMsg
                : (!Number.isNaN(retrySeconds) && retrySeconds > 0 && retrySeconds <= 120
                    ? `Muitas tentativas seguidas. Por segurança, aguarde ${retrySeconds} segundos e tente novamente.`
                    : 'Muitas tentativas em um curto período. Por segurança, aguarde 1 minuto e tente novamente.');

            applyFriendlyErrorMessage(error, ptMessage);

            if (!isLoginRequest) {
                toast.error(ptMessage);
            }

            return Promise.reject(error);
        }

        // B. TRATAMENTO DE BLOQUEIO / DESAFIO DO WAF DA CLOUDFLARE (HTTP 403 da borda)
        if (status === 403 && isEdgeOrCloudflareResponse(error)) {
            const wafMsg = 'Acesso bloqueado temporariamente pela proteção de segurança. Atualize a página e tente novamente.';
            applyFriendlyErrorMessage(error, wafMsg);

            if (!isLoginRequest) {
                toast.error(wafMsg);
            }

            return Promise.reject(error);
        }

        // C. INDISPONIBILIDADE TEMPORÁRIA DE GATEWAY / CLOUDFLARE (502, 503, 504, 520-524)
        if (status && (status === 502 || status === 503 || status === 504 || (status >= 520 && status <= 524))) {
            const gatewayMsg = 'Servidor temporariamente indisponível ou em atualização. Tente novamente em alguns instantes.';
            applyFriendlyErrorMessage(error, gatewayMsg);

            if (!isLoginRequest) {
                toast.error(gatewayMsg);
            }

            return Promise.reject(error);
        }

        // D. TRATAMENTO DE PERMISSÕES ALTERADAS DA API (HTTP 403 legítimo do backend)
        if (status === 403) {
            toast.warning('Atenção: Suas permissões foram alteradas pelo administrador.');
            const authStore = useAuthStore.getState();

            try {
                const baseURL = (api.defaults.baseURL || '').replace(/\/$/, '');
                const { data: novasPermissoes } = await axios.get(`${baseURL}/api/users/me/permissions`, {
                    headers: {
                        Authorization: `Bearer ${authStore.token}`,
                        'X-Company-Id': authStore.companyId
                    }
                });
                useAuthStore.setState({ permissions: novasPermissoes });
                window.location.href = '/dashboard';
            } catch {
                window.location.href = '/selecao-empresa';
            }
            return Promise.reject(error);
        }

        // E. TRATAMENTO DE RENOVAÇÃO DE SESSÃO (HTTP 401)
        if (
            status === 401 &&
            !originalRequest._retry &&
            !isLoginRequest &&
            !originalRequest.url?.includes('/refresh')
        ) {
            if (isRefreshing) {
                return new Promise(function (resolve, reject) {
                    failedQueue.push({ resolve, reject });
                })
                    .then(token => {
                        if (originalRequest.headers) {
                            originalRequest.headers['Authorization'] = `Bearer ${token}`;
                        }
                        return api(originalRequest);
                    })
                    .catch(err => Promise.reject(err));
            }

            originalRequest._retry = true;
            isRefreshing = true;

            const authStore = useAuthStore.getState();
            const refreshToken = authStore.refreshToken;

            if (!refreshToken) {
                isRefreshing = false;
                authStore.logout();
                window.location.href = '/login';
                return Promise.reject(error);
            }

            try {
                const baseURL = (api.defaults.baseURL || '').replace(/\/$/, '');

                const { data } = await axios.post(`${baseURL}/api/identity/refresh`, {
                    refreshToken: refreshToken
                });

                const newAccessToken = data?.accessToken || data?.data?.accessToken;
                const newRefreshToken = data?.refreshToken || data?.data?.refreshToken;

                if (!newAccessToken) {
                    throw new Error('A API não retornou um token válido.');
                }

                authStore.setTokens(newAccessToken, newRefreshToken);

                if (originalRequest.headers) {
                    originalRequest.headers['Authorization'] = `Bearer ${newAccessToken}`;
                }

                processQueue(null, newAccessToken);

                return api(originalRequest);

            } catch (refreshError: any) {
                processQueue(refreshError, null);

                // Se o refresh falhou por Rate Limit (429) ou queda momentânea de rede, não expulsa se puder evitar mensagem errada
                if (refreshError.response?.status === 429) {
                    toast.error('Muitas requisições seguidas. Aguarde alguns segundos e recarregue a página.');
                    return Promise.reject(refreshError);
                }

                toast.error('Sessão expirada por segurança. Faça login novamente.');
                authStore.logout();
                window.location.href = '/login';
                return Promise.reject(refreshError);
            } finally {
                isRefreshing = false;
            }
        }

        return Promise.reject(error);
    }
);