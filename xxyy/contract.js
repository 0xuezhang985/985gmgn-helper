/* XXYY published grid rules + rendered Chinese table heads. No account/row data. */
globalThis.xxDashboardContract = {
  "myTrades": {
    "panel": "dashboard-bd-myTrades",
    "wrapper": "trades trades-grid",
    "columns": [
      "交易时间",
      "类型",
      "价格 USD",
      "总额 USD",
      "{token}",
      "总额 {quote}",
      "交易者",
      "操作"
    ],
    "grid": "14% 6% repeat(4, 11%) calc(17% + 50px) minmax(50px, auto)",
    "headHeight": 40,
    "gap": "10px",
    "padding": "5px 20px",
    "cellPadding": "0px",
    "available": 1950,
    "headWidth": 1950
  },
  "holds": {
    "panel": "dashboard-bd-holds",
    "wrapper": "holds",
    "columns": [
      "代币",
      "利润",
      "P&L",
      "总买入",
      "持有中{quote}",
      "持有中代币",
      "总卖出",
      "操作"
    ],
    "grid": "minmax(0px, 1fr) 12% 8% 12% 12% 12% 12% minmax(100px, 10%)",
    "headHeight": 36,
    "gap": "2px",
    "padding": "10px 20px",
    "cellPadding": "0px",
    "available": 1950,
    "headWidth": 1950
  },
  "trades": {
    "panel": "dashboard-bd-trades",
    "wrapper": "trades",
    "columns": [
      "交易时间",
      "类型",
      "价格 USD",
      "总额 USD",
      "{token}",
      "总额 {quote}",
      "交易者",
      "操作"
    ],
    "grid": "14% 6% repeat(4, 11%) calc(17% + 50px) minmax(50px, auto)",
    "headHeight": 40,
    "gap": "10px",
    "padding": "5px 20px",
    "cellPadding": "0px",
    "available": 1950,
    "headWidth": 1950
  },
  "holders": {
    "panel": "dashboard-bd-holders",
    "wrapper": "holders",
    "columns": [
      "Rank",
      "钱包地址",
      "持仓量 / 价值",
      "占比",
      "利润",
      "{quote}来源",
      "Token来源",
      "余额（{quote}）",
      "最后交易时间",
      "买入 / 平均市值",
      "卖出 / 平均市值",
      "操作"
    ],
    "grid": "minmax(45px, 0.5fr) minmax(200px, 2fr) minmax(110px, 1.1fr) minmax(60px, 0.6fr) minmax(90px, 0.9fr) minmax(130px, 1.3fr) minmax(130px, 1.3fr) minmax(80px, 0.8fr) minmax(100px, 1fr) minmax(170px, 1.7fr) minmax(170px, 1.7fr) minmax(80px, 0.8fr)",
    "headHeight": 32,
    "gap": "0px",
    "padding": "0px",
    "cellPadding": "8px",
    "available": 1950,
    "headWidth": 1938
  },
  "topTraders": {
    "panel": "dashboard-bd-topTraders",
    "wrapper": "top-traders",
    "columns": [
      "排名",
      "钱包地址",
      "钱包余额",
      "利润",
      "买入 / 平均市值",
      "卖出 / 平均市值",
      "持仓",
      "操作"
    ],
    "grid": "minmax(45px, 0.45fr) minmax(180px, 1.8fr) minmax(100px, 1fr) minmax(100px, 1fr) minmax(170px, 1.7fr) minmax(170px, 1.7fr) minmax(140px, 1.4fr) minmax(80px, 0.8fr)",
    "headHeight": 32,
    "gap": "0px",
    "padding": "0px",
    "cellPadding": "8px",
    "available": 1950,
    "headWidth": 1950
  },
  "orders": {
    "panel": "dashboard-bd-orders",
    "wrapper": "order-manager",
    "columns": [
      "",
      "代币",
      "钱包",
      "数量/比例",
      "触发条件",
      "创建于",
      "目标价格",
      "执行状态",
      "滑点",
      "交易Fee",
      "创建时间/过期时间",
      "操作"
    ],
    "grid": "24px minmax(0px, 1fr) 7% 7% 13% 10% 8% 6% 5% 7% 12% 4%",
    "headHeight": 38,
    "gap": "10px",
    "padding": "10px 20px",
    "cellPadding": "0px",
    "available": 1950,
    "headWidth": 1950
  },
  "monitors": {
    "panel": "dashboard-bd-monitors",
    "wrapper": "wallets",
    "columns": [
      "全选",
      "钱包地址",
      "钱包分组",
      "余额{quote}",
      "最后交易时间",
      "操作"
    ],
    "grid": "minmax(160px, 1fr) 12% 10% 10% minmax(50px, 12%) minmax(130px, 20%)",
    "headHeight": 40,
    "gap": "10px",
    "padding": "10px 20px",
    "cellPadding": "0px",
    "available": 1950,
    "headWidth": 1950
  },
  "scanning": {
    "panel": "dashboard-bd-scanning",
    "wrapper": "scanning",
    "columns": [
      "代币",
      "CA",
      "创建时间",
      "市值",
      "持有者"
    ],
    "grid": "minmax(0px, 1fr) 25% 30% 12% 10%",
    "headHeight": 36,
    "gap": "10px",
    "padding": "10px",
    "cellPadding": "0px",
    "available": 1950,
    "headWidth": 1926
  }
};
