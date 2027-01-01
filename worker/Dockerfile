# Build from the repository root, because the built-in company list lives in backend/:
#   docker build -f worker/Dockerfile .
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src/worker
COPY worker/.mvn .mvn
COPY worker/mvnw worker/pom.xml ./
RUN ./mvnw -q -B dependency:go-offline
COPY backend/src/data /src/backend/src/data
COPY worker/src src
RUN ./mvnw -q -B -DskipTests package

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /src/worker/target/worker.jar worker.jar
USER nobody
ENTRYPOINT ["java", "-jar", "worker.jar"]
