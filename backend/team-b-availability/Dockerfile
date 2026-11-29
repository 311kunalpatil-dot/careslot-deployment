FROM maven:3.9-eclipse-temurin-17 AS build

WORKDIR /build
COPY pom.xml ./
COPY src ./src
RUN mvn -q -DskipTests compile dependency:copy-dependencies -DoutputDirectory=target/dependency

FROM eclipse-temurin:17-jre-alpine

WORKDIR /app
COPY --from=build /build/target/classes ./classes
COPY --from=build /build/target/dependency ./dependency
RUN mkdir -p /app/data

EXPOSE 4002

CMD ["java", "-cp", "classes:dependency/*", "com.teamb.scheduler.Main"]
