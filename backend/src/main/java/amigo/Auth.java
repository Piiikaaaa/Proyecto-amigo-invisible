package amigo;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** Identidad de quien hace la petición. Las cuentas las gestiona Supabase Auth; aquí solo se validan. */
final class Auth {
    private Auth() {}

    /** Usuario autenticado. {@code emailConfirmed} es imprescindible para ser administrador. */
    record User(String id, String email, boolean emailConfirmed) {}

    /** Valida un access token. Devuelve null si no es válido o ha caducado. Lanza StorageException si el servicio de cuentas falla. */
    interface Authenticator {
        User verify(String accessToken);
    }

    /** Quién es administrador: correos fijados por configuración (ADMIN_EMAIL) y confirmados. */
    static final class Admins {
        private final Set<String> emails;

        Admins(Set<String> emails) {
            Set<String> lower = new java.util.LinkedHashSet<>();
            for (String e : emails) lower.add(e.trim().toLowerCase(Locale.ROOT));
            this.emails = lower;
        }

        boolean isAdmin(User u) {
            return u != null && u.emailConfirmed() && u.email() != null
                    && emails.contains(u.email().trim().toLowerCase(Locale.ROOT));
        }

        boolean isEmpty() { return emails.isEmpty(); }
    }

    /**
     * Valida el token preguntando a Supabase Auth (GET /auth/v1/user). Así no hay que gestionar
     * claves de firma JWT ni su rotación. Las respuestas válidas se guardan 60 s en memoria.
     */
    static final class SupabaseAuthenticator implements Authenticator {
        private static final long CACHE_MS = 60_000;
        private static final int CACHE_MAX = 5_000;

        private record Cached(User user, long until) {}

        private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
        private final String url;
        private final String apiKey;
        private final Map<String, Cached> cache = new ConcurrentHashMap<>();

        SupabaseAuthenticator(String supabaseUrl, String apiKey) {
            String u = supabaseUrl.trim();
            while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
            this.url = u + "/auth/v1/user";
            this.apiKey = apiKey.trim();
        }

        @Override
        @SuppressWarnings("unchecked")
        public User verify(String token) {
            if (token == null || token.isBlank() || token.length() > 4096) return null;
            String k = sha256(token);
            long now = System.currentTimeMillis();
            Cached c = cache.get(k);
            if (c != null && c.until > now) return c.user;

            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(10))
                    .header("apikey", apiKey)
                    .header("Authorization", "Bearer " + token)
                    .header("Accept", "application/json")
                    .GET();
            try {
                HttpResponse<String> res = http.send(b.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                int code = res.statusCode();
                if (code == 401 || code == 403 || code == 400) return null;          // token inválido o caducado
                if (code >= 400) throw new StorageException("Supabase Auth respondió " + code);
                Map<String, Object> m = (Map<String, Object>) Json.parse(res.body());
                String id = m.get("id") instanceof String s ? s : null;
                if (id == null) return null;
                String email = m.get("email") instanceof String s ? s : null;
                boolean confirmed = m.get("email_confirmed_at") instanceof String s && !s.isBlank()
                        || m.get("confirmed_at") instanceof String s2 && !s2.isBlank();
                User u = new User(id, email, confirmed);
                if (cache.size() > CACHE_MAX) cache.clear();
                cache.put(k, new Cached(u, now + CACHE_MS));
                return u;
            } catch (IOException e) {
                throw new StorageException("No se pudo contactar con Supabase Auth (" + e.getClass().getSimpleName() + ")", e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new StorageException("Petición interrumpida", e);
            }
        }

        private static String sha256(String s) {
            try {
                return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        }
    }

    /** SOLO desarrollo y tests (AUTH=dev): el token es «dev:correo». No usar nunca en producción. */
    static final class DevAuthenticator implements Authenticator {
        @Override
        public User verify(String token) {
            if (token == null || !token.startsWith("dev:") || token.length() < 6) return null;
            String email = token.substring(4);
            return new User("dev-" + email.toLowerCase(Locale.ROOT), email, true);
        }
    }
}
