# Image du front Neo4Link : build Vite, puis fichiers statiques servis par nginx.
#
#   docker build -t neo4link-front .
#   docker run -p 3000:80 -e API_TARGET=http://backend:8000 neo4link-front
#
# Voir la section « Docker » du README pour les options.

# ---------- Étape 1 : build de l'application ----------
FROM node:24-alpine AS build
WORKDIR /app

# Dépendances d'abord : cette couche reste en cache tant que package*.json ne change pas
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Lue par Vite au moment du build (la valeur est figée dans le JS généré) :
#   false = le front appelle le vrai back via /api
#   true  = API simulée, aucun back nécessaire
ARG VITE_USE_MOCK=false
RUN npm run build

# ---------- Étape 2 : service des fichiers statiques ----------
FROM nginx:stable-alpine

# Adresse du back, lue au démarrage du conteneur (sans « / » final).
# Modifiable sans rebuild : docker run -e API_TARGET=http://autre-hote:8000 ...
ENV API_TARGET=http://backend:8000

# Demande à l'image nginx d'exposer le DNS du conteneur dans NGINX_LOCAL_RESOLVERS
# (utilisé par la directive resolver du template).
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1

# L'image nginx remplace les ${VARIABLES} des fichiers de /etc/nginx/templates au démarrage
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
