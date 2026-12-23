package amigo;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Un sorteo de amigo invisible. El reparto (quién regala a quién) se decide al crearlo. */
final class Game {

    enum Mode { SIMPLE, THEMED }

    static final class Participant {
        String id;
        String name;
        /** Id de la persona a la que regala. Nunca se expone en la API salvo a su propietario. */
        String targetId;
        /** Tema de regalo asignado (solo modo THEMED). */
        String theme;
        /** Token secreto que se entrega al abrir el regalo; null mientras no lo haya abierto. */
        String token;
        long drawnAt;

        boolean drawn() { return token != null; }
    }

    String id;
    String adminToken;
    /** Cuenta del organizador (id de Supabase Auth). Null en sorteos creados antes de existir las cuentas. */
    String ownerId;
    String ownerEmail;
    String title;
    /** Texto legible del presupuesto (derivado de budgetMin/budgetMax), p. ej. «Entre 10 € y 20 €». */
    String budget;
    Double budgetMin;
    Double budgetMax;
    Mode mode;
    long createdAt;
    final List<String> themes = new ArrayList<>();
    final List<Participant> participants = new ArrayList<>();

    Participant participant(String pid) {
        if (pid == null) return null;
        for (Participant p : participants) if (p.id.equals(pid)) return p;
        return null;
    }

    int drawnCount() {
        int n = 0;
        for (Participant p : participants) if (p.drawn()) n++;
        return n;
    }

    // ---------- persistencia ----------

    Map<String, Object> toMap() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", id);
        m.put("adminToken", adminToken);
        m.put("ownerId", ownerId);
        m.put("ownerEmail", ownerEmail);
        m.put("title", title);
        m.put("budget", budget);
        m.put("budgetMin", budgetMin);
        m.put("budgetMax", budgetMax);
        m.put("mode", mode.name());
        m.put("createdAt", createdAt);
        m.put("themes", new ArrayList<>(themes));
        List<Object> ps = new ArrayList<>();
        for (Participant p : participants) {
            Map<String, Object> pm = new LinkedHashMap<>();
            pm.put("id", p.id);
            pm.put("name", p.name);
            pm.put("targetId", p.targetId);
            pm.put("theme", p.theme);
            pm.put("token", p.token);
            pm.put("drawnAt", p.drawnAt);
            ps.add(pm);
        }
        m.put("participants", ps);
        return m;
    }

    @SuppressWarnings("unchecked")
    static Game fromMap(Map<String, Object> m) {
        Game g = new Game();
        g.id = (String) m.get("id");
        g.adminToken = (String) m.get("adminToken");
        g.ownerId = (String) m.get("ownerId");
        g.ownerEmail = (String) m.get("ownerEmail");
        g.title = (String) m.get("title");
        g.budget = (String) m.get("budget");
        g.budgetMin = m.get("budgetMin") instanceof Number n1 ? n1.doubleValue() : null;
        g.budgetMax = m.get("budgetMax") instanceof Number n2 ? n2.doubleValue() : null;
        g.mode = Mode.valueOf((String) m.get("mode"));
        g.createdAt = ((Number) m.get("createdAt")).longValue();
        if (m.get("themes") instanceof List<?> ts) for (Object t : ts) g.themes.add((String) t);
        for (Object o : (List<Object>) m.get("participants")) {
            Map<String, Object> pm = (Map<String, Object>) o;
            Participant p = new Participant();
            p.id = (String) pm.get("id");
            p.name = (String) pm.get("name");
            p.targetId = (String) pm.get("targetId");
            p.theme = (String) pm.get("theme");
            p.token = (String) pm.get("token");
            p.drawnAt = pm.get("drawnAt") instanceof Number n ? n.longValue() : 0L;
            g.participants.add(p);
        }
        return g;
    }
}
