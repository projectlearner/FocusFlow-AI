FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    fonts-noto-cjk \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 複製根目錄與各子資料夾的 package 檔
COPY package.json package-lock.json* ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

# 於各子資料夾分別安裝依賴（避開 workspace 路徑錯誤）
RUN npm install --prefix backend
RUN npm install --prefix frontend

# 複製其餘所有原始碼
COPY . .

# 建置前端靜態檔到 frontend/dist
RUN npm run build:frontend

ENV NODE_ENV=production
EXPOSE 4000

CMD ["npm", "start"]