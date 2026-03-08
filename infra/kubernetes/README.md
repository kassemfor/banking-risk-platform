# Kubernetes

This folder is intended to store Kubernetes manifests for deploying the microservices, agents and associated infrastructure.  For each service you would create a Deployment, Service, and potentially ConfigMap or Secret.  Here is an example manifest for the data‑ingestion‑service.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: data-ingestion-service
spec:
  replicas: 2
  selector:
    matchLabels:
      app: data-ingestion-service
  template:
    metadata:
      labels:
        app: data-ingestion-service
    spec:
      containers:
      - name: data-ingestion-service
        image: data-ingestion-service:latest
        ports:
        - containerPort: 4001
```

You would then expose the service using a Service resource and configure ingress as required.