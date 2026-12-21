package amigo;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** Tests sin dependencias (no hace falta JUnit). Ejecutar con ./test.sh */
public final class SelfTest {
    private static int checks = 0;

    private static void check(boolean cond, String msg) {
        checks++;
        if (!cond) throw new AssertionError("FALLO: " + msg);
    }

    private static void expectError(int status, Runnable r, String msg) {
        try {
            r.run();
        } catch (ApiException e) {
            check(e.status == status, msg + " (esperado " + status + ", fue " + e.status + ")");
            return;
        }
        throw new AssertionError("FALLO: no lanzó error: " + msg);
    }

    private static List<String> names(int n) {
        List<String> l = new ArrayList<>();
        for (int i = 0; i < n; i++) l.add("Persona" + i);
        return l;
    }

    public static void main(String[] args) throws Exception {
        Path tmp = Files.createTempDirectory("amigo-test");
        Path file = tmp.resolve("games.json");
        GameService svc = new GameService(new FileGameRepository(file));
        SecureRandom rnd = new SecureRandom();

        // 1) derangement: permutación válida y sin puntos fijos, para muchos tamaños y repeticiones
        for (int n = 2; n <= 60; n++) {
            for (int rep = 0; rep < 300; rep++) {
                int[] p = GameService.derangement(n, rnd);
                Set<Integer> seen = new HashSet<>();
                for (int i = 0; i < n; i++) {
                    check(p[i] != i, "nadie se toca a sí mismo (n=" + n + ")");
                    check(seen.add(p[i]), "nadie se repite como receptor (n=" + n + ")");
                }
                check(seen.size() == n, "es una permutación completa");
            }
        }

        // 2) sorteo completo: cada persona abre su regalo, todos los receptores son distintos
        for (int n : new int[]{3, 4, 5, 8, 20, 60}) {
            for (int rep = 0; rep < 50; rep++) {
                Game g = svc.create("Test", "simple", names(n), null, null, null);
                Set<String> targets = new HashSet<>();
                for (Game.Participant p : g.participants) {
                    GameService.DrawResult r = svc.draw(g.id, p.id, null);
                    check(r.firstTime(), "primera vez");
                    check(!r.targetName().equals(r.participantName()), "no se toca a sí mismo");
                    check(targets.add(r.targetName()), "el nombre " + r.targetName() + " no se repite");
                    check(r.theme() == null, "modo simple sin tema");
                }
                check(targets.size() == n, "todos aparecen exactamente una vez");
            }
        }

        // 3) abrir dos veces: sin token -> 409; con token -> mismo resultado
        Game g = svc.create("Reabrir", "simple", names(4), null, null, null);
        GameService.DrawResult first = svc.draw(g.id, "p0", null);
        expectError(409, () -> svc.draw(g.id, "p0", null), "segundo intento sin token");
        expectError(409, () -> svc.draw(g.id, "p0", "token-falso"), "segundo intento con token falso");
        GameService.DrawResult again = svc.draw(g.id, "p0", first.token());
        check(again.targetName().equals(first.targetName()), "con token se ve el mismo resultado");
        check(!again.firstTime(), "no es primera vez");

        // 4) el organizador puede permitir volver a ver; el reparto NO cambia
        expectError(403, () -> svc.allowReview(g.id, "mal", "p0"), "token de admin incorrecto");
        svc.allowReview(g.id, g.adminToken, "p0");
        GameService.DrawResult reopened = svc.draw(g.id, "p0", null);
        check(reopened.targetName().equals(first.targetName()), "el reparto no cambia tras permitir revisar");

        // 5) modo con tema
        Game t = svc.create("Tema", "themed", names(6), List.of("Hecho a mano", "Comestible"), 10.0, 15.0);
        int hand = 0;
        for (Game.Participant p : t.participants) {
            GameService.DrawResult r = svc.draw(t.id, p.id, null);
            check(r.theme() != null, "tiene tema");
            check("Entre 10 € y 15 €".equals(r.budget()), "tiene presupuesto");
            if (r.theme().equals("Hecho a mano")) hand++;
        }
        check(hand == 3, "con 6 personas y 2 temas, reparto equilibrado 3/3 (fue " + hand + ")");
        Game t1 = svc.create("Un tema", "THEMED", names(5), List.of("Libros"), null, null);
        for (Game.Participant p : t1.participants) check("Libros".equals(p.theme), "con un solo tema todos reciben el mismo");

        // 5b) gasto mínimo/máximo también en modo clásico
        Game b1 = svc.create("Pres", "simple", names(3), null, 5.0, 20.5);
        check("Entre 5 € y 20,50 €".equals(svc.draw(b1.id, "p0", null).budget()), "mínimo y máximo con decimales");
        check("Hasta 20 €".equals(GameService.formatBudget(null, 20.0)), "solo máximo");
        check("Desde 10 €".equals(GameService.formatBudget(10.0, null)), "solo mínimo");
        check(GameService.formatBudget(null, null) == null, "sin presupuesto");
        check(svc.create("P", "simple", names(3), null, 0.0, 30.0).budget.equals("Hasta 30 €"), "mínimo 0 = sin mínimo");
        expectError(400, () -> svc.create("x", "simple", names(3), null, 30.0, 10.0), "mínimo mayor que máximo");
        expectError(400, () -> svc.create("x", "simple", names(3), null, -1.0, 10.0), "gasto negativo");
        expectError(400, () -> svc.create("x", "simple", names(3), null, null, 0.0), "máximo 0");

        // 6) validaciones
        expectError(400, () -> svc.create("x", "simple", names(2), null, null, null), "menos de 3 participantes");
        expectError(400, () -> svc.create("x", "simple", List.of("Ana", "ana", "Luis"), null, null, null), "nombres repetidos (sin distinguir mayúsculas)");
        expectError(400, () -> svc.create("x", "themed", names(3), List.of(), null, null), "modo tema sin tema");
        expectError(400, () -> svc.create("x", "raro", names(3), null, null, null), "modo inválido");
        expectError(400, () -> svc.create("x", "simple", names(61), null, null, null), "demasiados participantes");
        expectError(404, () -> svc.get("noexiste"), "sorteo inexistente");
        expectError(404, () -> svc.draw(g.id, "p99", null), "participante inexistente");

        // 7) persistencia: al reiniciar se conserva todo, incluido quién ya abrió
        GameService svc2 = new GameService(new FileGameRepository(file));
        Game loaded = svc2.get(g.id);
        check(loaded.participant("p0").drawn(), "persistió el estado 'abierto'");
        GameService.DrawResult after = svc2.draw(g.id, "p0", reopened.token());
        check(after.targetName().equals(first.targetName()), "mismo resultado tras reiniciar");

        // 7b) carrera: 8 dispositivos abren el MISMO nombre a la vez -> solo uno lo consigue
        for (int round = 0; round < 20; round++) {
            Game race = svc.create("Carrera", "simple", names(4), null, null, null);
            java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(8);
            java.util.concurrent.CountDownLatch go = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.atomic.AtomicInteger ok = new java.util.concurrent.atomic.AtomicInteger();
            java.util.concurrent.atomic.AtomicInteger conflict = new java.util.concurrent.atomic.AtomicInteger();
            List<java.util.concurrent.Future<?>> fs = new ArrayList<>();
            for (int k = 0; k < 8; k++) fs.add(pool.submit(() -> {
                try { go.await(); svc.draw(race.id, "p1", null); ok.incrementAndGet(); }
                catch (ApiException e) { if (e.status == 409) conflict.incrementAndGet(); }
                catch (InterruptedException ignored) { }
            }));
            go.countDown();
            for (java.util.concurrent.Future<?> f : fs) f.get();
            pool.shutdown();
            check(ok.get() == 1 && conflict.get() == 7, "carrera: exactamente 1 gana (ok=" + ok + ", 409=" + conflict + ")");
        }

        // 7c) purga de sorteos caducados
        Game old = svc.create("Viejo", "simple", names(3), null, null, null);
        old.createdAt = System.currentTimeMillis() - 200L * 86_400_000L;
        check(new FileGameRepository(null).purgeOlderThan(0) == 0, "purga sin datos");
        GameRepository repo = new FileGameRepository(tmp.resolve("purga.json"));
        repo.insert(old);
        Game fresh = svc.create("Nuevo", "simple", names(3), null, null, null);
        repo.insert(fresh);
        check(repo.purgeOlderThan(System.currentTimeMillis() - 120L * 86_400_000L) == 1, "se purga solo el caducado");
        check(repo.find(old.id) == null && repo.find(fresh.id) != null, "el nuevo se conserva");

        // 8) JSON
        String weird = "Ñandú \"cita\" \\ barra\nnueva línea 🎄 \u0001";
        Object back = Json.parse(Json.write(java.util.Map.of("k", weird, "l", List.of(1L, true))));
        check(((java.util.Map<?, ?>) back).get("k").equals(weird), "JSON ida y vuelta con caracteres especiales");
        check(Json.parse("{\"a\": \"\\u00e9\"}") instanceof java.util.Map<?, ?> m && "é".equals(m.get("a")), "escape unicode");

        System.out.println("OK: " + checks + " comprobaciones superadas");
    }
}
