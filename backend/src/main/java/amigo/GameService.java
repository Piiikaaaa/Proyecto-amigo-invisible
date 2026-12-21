package amigo;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Lógica del sorteo. No guarda estado propio: todo está en el {@link GameRepository}.
 * La exclusión entre peticiones simultáneas la garantiza {@link GameRepository#claimDraw} (atómico).
 */
final class GameService {

    static final int MIN_PARTICIPANTS = 3;
    static final int MAX_PARTICIPANTS = 60;
    static final int MAX_NAME = 40;
    static final int MAX_TITLE = 60;
    static final int MAX_THEMES = 12;
    static final int MAX_THEME = 80;
    static final double MAX_MONEY = 100_000;

    private static final String ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // sin caracteres ambiguos

    record DrawResult(String participantName, String targetName, String theme, String budget,
                      String token, boolean firstTime) {}

    private final GameRepository repo;
    private final SecureRandom random;

    GameService(GameRepository repo) { this(repo, new SecureRandom()); }

    GameService(GameRepository repo, SecureRandom random) {
        this.repo = repo;
        this.random = random;
    }

    // ---------- crear ----------

    Game create(String title, String modeRaw, List<String> rawNames,
                List<String> rawThemes, Double budgetMin, Double budgetMax) {

        Game.Mode mode;
        try {
            mode = Game.Mode.valueOf(String.valueOf(modeRaw).toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new ApiException(400, "Modo de sorteo no válido.");
        }

        List<String> names = cleanList(rawNames, MAX_NAME, "nombre");
        Set<String> seen = new HashSet<>();
        for (String n : names) {
            if (!seen.add(n.toLowerCase(Locale.ROOT)))
                throw new ApiException(400, "El nombre «" + n + "» está repetido. Cada participante debe tener un nombre distinto.");
        }
        if (names.size() < MIN_PARTICIPANTS)
            throw new ApiException(400, "Hacen falta al menos " + MIN_PARTICIPANTS + " participantes.");
        if (names.size() > MAX_PARTICIPANTS)
            throw new ApiException(400, "Máximo " + MAX_PARTICIPANTS + " participantes.");

        Game g = new Game();
        g.mode = mode;
        g.title = clean(title, MAX_TITLE);
        if (g.title.isEmpty()) g.title = "Amigo invisible";
        g.createdAt = System.currentTimeMillis();

        if (mode == Game.Mode.THEMED) {
            List<String> themes = cleanList(rawThemes, MAX_THEME, "tema");
            Set<String> tseen = new HashSet<>();
            themes.removeIf(t -> !tseen.add(t.toLowerCase(Locale.ROOT)));
            if (themes.isEmpty()) throw new ApiException(400, "Añade al menos un tema de regalo.");
            if (themes.size() > MAX_THEMES) throw new ApiException(400, "Máximo " + MAX_THEMES + " temas.");
            g.themes.addAll(themes);
        }

        // Gasto mínimo y máximo (opcionales, en ambos modos). Un mínimo de 0 equivale a «sin mínimo».
        Double min = money(budgetMin, "mínimo");
        Double max = money(budgetMax, "máximo");
        if (min != null && min == 0) min = null;
        if (max != null && max <= 0) throw new ApiException(400, "El gasto máximo debe ser mayor que 0.");
        if (min != null && max != null && min > max)
            throw new ApiException(400, "El gasto mínimo no puede ser mayor que el máximo.");
        g.budgetMin = min;
        g.budgetMax = max;
        g.budget = formatBudget(min, max);

        for (int i = 0; i < names.size(); i++) {
            Game.Participant p = new Game.Participant();
            p.id = "p" + i;
            p.name = names.get(i);
            g.participants.add(p);
        }

        // Reparto: permutación sin puntos fijos (nadie se toca a sí mismo), cada persona
        // recibe exactamente una y es la receptora de exactamente una.
        int[] perm = derangement(names.size(), random);
        for (int i = 0; i < perm.length; i++) g.participants.get(i).targetId = g.participants.get(perm[i]).id;

        // Temas: reparto equilibrado (si hay varios, se reparten de forma uniforme y aleatoria).
        if (mode == Game.Mode.THEMED) {
            List<String> pool = new ArrayList<>();
            for (int i = 0; i < names.size(); i++) pool.add(g.themes.get(i % g.themes.size()));
            Collections.shuffle(pool, random);
            for (int i = 0; i < names.size(); i++) g.participants.get(i).theme = pool.get(i);
        }

        g.id = token(10);          // 31^10 combinaciones: una colisión haría fallar el INSERT (clave primaria)
        g.adminToken = token(24);
        repo.insert(g);
        return g;
    }

    /** Comprobación de que el almacenamiento responde. Lanza StorageException si no. */
    void ping() { repo.ping(); }

    // ---------- consultar ----------

    Game get(String id) {
        Game g = repo.find(id);
        if (g == null) throw new ApiException(404, "Este sorteo no existe o ha caducado.");
        return g;
    }

    Game admin(String id, String adminToken) {
        Game g = get(id);
        if (!safeEquals(g.adminToken, adminToken)) throw new ApiException(403, "El enlace de organizador no es válido.");
        return g;
    }

    // ---------- sacar amigo invisible ----------

    DrawResult draw(String gameId, String participantId, String token) {
        Game g = get(gameId);
        Game.Participant p = g.participant(participantId);
        if (p == null) throw new ApiException(404, "Esa persona no está en este sorteo.");

        if (p.drawn()) {
            if (token != null && safeEquals(p.token, token)) return result(g, p, false);
            throw alreadyOpened(p);
        }

        String newToken = token(20);
        long now = System.currentTimeMillis();
        // Atómico: si dos dispositivos abren el mismo nombre a la vez, solo uno lo consigue.
        if (!repo.claimDraw(g.id, p.id, newToken, now)) throw alreadyOpened(p);
        p.token = newToken;
        p.drawnAt = now;
        return result(g, p, true);
    }

    private static ApiException alreadyOpened(Game.Participant p) {
        return new ApiException(409, p.name + " ya ha abierto su regalo desde otro dispositivo. "
                + "Si has sido tú, pide al organizador que te deje volver a verlo.");
    }

    /** El organizador permite que alguien vuelva a ver su resultado (p. ej. cambió de móvil). El reparto no cambia. */
    void allowReview(String gameId, String adminToken, String participantId) {
        Game g = admin(gameId, adminToken);
        Game.Participant p = g.participant(participantId);
        if (p == null) throw new ApiException(404, "Esa persona no está en este sorteo.");
        repo.clearDraw(g.id, p.id);
    }

    private DrawResult result(Game g, Game.Participant p, boolean first) {
        Game.Participant target = g.participant(p.targetId);
        return new DrawResult(p.name, target.name, p.theme, g.budget, p.token, first);
    }

    // ---------- utilidades ----------

    private static Double money(Double v, String what) {
        if (v == null) return null;
        if (v.isNaN() || v.isInfinite()) throw new ApiException(400, "El gasto " + what + " no es válido.");
        if (v < 0) throw new ApiException(400, "El gasto " + what + " no puede ser negativo.");
        if (v > MAX_MONEY) throw new ApiException(400, "El gasto " + what + " es demasiado alto.");
        return Math.round(v * 100) / 100.0;
    }

    /** Texto legible: «Entre 10 € y 20 €», «Hasta 20 €», «Desde 10 €» o null si no hay presupuesto. */
    static String formatBudget(Double min, Double max) {
        if (min == null && max == null) return null;
        if (min != null && max != null) return min.equals(max) ? "Exactamente " + euros(min) : "Entre " + euros(min) + " y " + euros(max);
        if (max != null) return "Hasta " + euros(max);
        return "Desde " + euros(min);
    }

    private static String euros(double v) {
        if (v == Math.rint(v)) return String.format(Locale.ROOT, "%d", (long) v) + " €";
        return String.format(Locale.ROOT, "%.2f", v).replace('.', ',') + " €";
    }

    /**
     * Permutación aleatoria uniforme sin puntos fijos (derangement) por rechazo:
     * se baraja con Fisher–Yates hasta que nadie queda en su sitio (≈ e intentos de media).
     */
    static int[] derangement(int n, SecureRandom random) {
        if (n < 2) throw new IllegalArgumentException("Se necesitan al menos 2 elementos");
        int[] perm = new int[n];
        boolean ok;
        do {
            for (int i = 0; i < n; i++) perm[i] = i;
            for (int i = n - 1; i > 0; i--) {
                int j = random.nextInt(i + 1);
                int t = perm[i]; perm[i] = perm[j]; perm[j] = t;
            }
            ok = true;
            for (int i = 0; i < n; i++) if (perm[i] == i) { ok = false; break; }
        } while (!ok);
        return perm;
    }

    private String token(int len) {
        StringBuilder sb = new StringBuilder(len);
        for (int i = 0; i < len; i++) sb.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        return sb.toString();
    }

    private static boolean safeEquals(String a, String b) {
        if (a == null || b == null) return false;
        return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
    }

    /** Recorta, colapsa espacios y elimina caracteres de control. */
    private static String clean(String s, int max) {
        if (s == null) return "";
        String t = s.replaceAll("\\p{Cntrl}", " ").replaceAll("\\s+", " ").strip();
        if (t.length() > max) throw new ApiException(400, "«" + t.substring(0, Math.min(20, t.length())) + "…» es demasiado largo (máximo " + max + " caracteres).");
        return t;
    }

    private static List<String> cleanList(List<String> raw, int max, String what) {
        List<String> out = new ArrayList<>();
        if (raw == null) return out;
        for (String s : raw) {
            String t = clean(s, max);
            if (!t.isEmpty()) out.add(t);
        }
        return out;
    }
}
