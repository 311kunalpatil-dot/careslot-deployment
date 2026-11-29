FROM eclipse-temurin:17-jdk-alpine

WORKDIR /app

COPY AppointmentScheduler.java Json.java SchedulerServer.java TeamCClient.java ./
RUN javac SchedulerServer.java AppointmentScheduler.java Json.java TeamCClient.java

EXPOSE 4001

CMD ["java", "SchedulerServer"]
