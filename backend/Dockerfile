FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY src ./src
RUN mkdir out \
 && javac --release 17 -d out src/main/java/amigo/*.java \
 && jar --create --file amigo-invisible.jar --main-class amigo.Main -C out .

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/amigo-invisible.jar .
# Render define PORT automáticamente. Los datos viven en Supabase (SUPABASE_URL / SUPABASE_SECRET_KEY).
EXPOSE 8080
CMD ["java", "-jar", "amigo-invisible.jar"]
