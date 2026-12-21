package amigo;

import java.nio.file.Path;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Punto de entrada. Configuración por variables de entorno:
 *
 *   PORT                   puerto (Render lo define solo; por defecto 8080)
 *   SUPABASE_URL           https://xxxx.supabase.co  (activa el almacenamiento en Supabase)
 *   SUPABASE_SECRET_KEY    clave secreta (sb_secret_…) o service_role antigua. SOLO en el backend.
 *   CORS_ORIGINS           orígenes del frontend permitidos, separados por comas
 *   STORAGE                "supabase" o "file" (por defecto: supabase si hay SUPABASE_URL, si no file)
 *   AMIGO_DATA_FILE        fichero JSON para STORAGE=file (por defecto data/games.json)
 *   AMIGO_RETENTION_DAYS   días que se conserva un sorteo (por defecto 120; 0 = para siempre)
 *   TRUST_PROXY            "true" detrás de un proxy que envía X-Forwarded-For (Render: sí)
 */
public final class Main {
    private Main() {}

    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(env("PORT", "8080"));
        int retention = Integer.parseInt(env("AMIGO_RETENTION_DAYS", "120"));
        boolean trustProxy = Boolean.parseBoolean(env("TRUST_PROXY", "false"));
        Set<String> cors = parseOrigins(env("CORS_ORIGINS", ""));

        GameRepository repo = createRepository();
        HttpApp app = new HttpApp(port, new GameService(repo), trustProxy, cors);
        Runtime.getRuntime().addShutdownHook(new Thread(app::stop));
        app.start();
        schedulePurge(repo, retention);

        System.out.println("Amigo Invisible (API) escuchando en el puerto " + app.port());
        System.out.println("CORS permitido para: " + (cors.isEmpty() ? "(nadie: solo mismo origen)" : cors));
    }

    private static GameRepository createRepository() {
        String url = env("SUPABASE_URL", "");
        String key = env("SUPABASE_SECRET_KEY", env("SUPABASE_SERVICE_ROLE_KEY", ""));
        String storage = env("STORAGE", url.isEmpty() ? "file" : "supabase").toLowerCase();

        if (storage.equals("supabase")) {
            if (url.isEmpty() || key.isEmpty())
                throw new IllegalStateException("STORAGE=supabase requiere SUPABASE_URL y SUPABASE_SECRET_KEY");
            System.out.println("Almacenamiento: Supabase (" + url + ")");
            return new SupabaseGameRepository(url, key);
        }
        Path file = Path.of(env("AMIGO_DATA_FILE", "data/games.json"));
        System.out.println("Almacenamiento: fichero " + file + "  (SOLO desarrollo: en Render el disco se borra)");
        return new FileGameRepository(file);
    }

    private static void schedulePurge(GameRepository repo, int retentionDays) {
        if (retentionDays <= 0) return;
        ScheduledExecutorService sched = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "purga");
            t.setDaemon(true);
            return t;
        });
        sched.scheduleAtFixedRate(() -> {
            try {
                long cutoff = System.currentTimeMillis() - retentionDays * 86_400_000L;
                int n = repo.purgeOlderThan(cutoff);
                if (n > 0) System.out.println("Sorteos caducados eliminados: " + n);
            } catch (Exception e) {
                System.err.println("No se pudo purgar sorteos caducados: " + e.getMessage());
            }
        }, 1, 24 * 60, TimeUnit.MINUTES);
    }

    private static Set<String> parseOrigins(String raw) {
        Set<String> out = new LinkedHashSet<>();
        for (String o : raw.split(",")) {
            String t = o.trim();
            while (t.endsWith("/")) t = t.substring(0, t.length() - 1);
            if (!t.isEmpty()) out.add(t);
        }
        return out;
    }

    private static String env(String key, String def) {
        String v = System.getenv(key);
        return v == null || v.isBlank() ? def : v;
    }
}
