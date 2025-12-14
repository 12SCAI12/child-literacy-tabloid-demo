// Vue应用主文件 - 新版本
const { createApp } = Vue;

// 创建Vue应用
const app = createApp({
  data() {
    return {
      // 表单数据
      theme: '',
      title: '',
      apiKey: '',

      // 词汇相关
      themeVocabulary: [],
      selectedVocabulary: [],
      newVocabulary: '',

      // 状态数据
      generating: false,
      progress: 0,
      progressText: '',
      estimatedTime: 0,
      imageUrl: '',

      // 作品列表
      works: [],

      // 词汇数据
      vocabularies: VOCABULARIES,

      // 高级配置
      advancedConfig: {
        aspectRatio: '3:4', // 默认A4竖版
        resolution: '4K', // 默认4K
        outputFormat: 'png' // 默认PNG
      },

      // 配置
      config: {
        maxWorks: 50, // 最大保存作品数
        autoSave: true // 自动保存
      }
    }
  },

  computed: {
    // 是否可以生成
    canGenerate() {
      return this.theme && this.title && this.apiKey && this.selectedVocabulary.length > 0 && !this.generating;
    },

    // 当前主题的词汇数量
    currentVocabularyCount() {
      return getVocabularyCount(this.theme);
    }
  },

  watch: {
    // 监听高级配置变化
    advancedConfig: {
      handler(newVal) {
        saveToLocalStorage('advancedConfig', newVal);
      },
      deep: true
    }
  },

  methods: {
    // 格式化日期
    formatDate(date) {
      if (!date) return '';
      const d = new Date(date);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      return `${year}-${month}-${day} ${hours}:${minutes}`;
    },

    // 主题变化时加载词汇
    onThemeChange(theme) {
      if (theme && this.vocabularies[theme]) {
        this.themeVocabulary = this.vocabularies[theme];
        this.selectedVocabulary = [...this.vocabularies[theme]];
      } else {
        this.themeVocabulary = [];
        this.selectedVocabulary = [];
      }
    },

    // 全选词汇
    selectAllVocabulary() {
      this.selectedVocabulary = [...this.themeVocabulary];
    },

    // 清空选择
    clearAllVocabulary() {
      this.selectedVocabulary = [];
    },

    // 添加自定义词汇
    addCustomVocabulary() {
      if (!this.newVocabulary.trim()) {
        showWarningMessage('请输入词汇');
        return;
      }

      const parts = this.newVocabulary.trim().split(/\s+/);
      if (parts.length < 2) {
        showWarningMessage('请输入正确的格式：汉字 拼音');
        return;
      }

      const chinese = parts[0];
      const pinyin = parts.slice(1).join(' ');
      const word = `${chinese} ${pinyin}`;

      if (!this.selectedVocabulary.includes(word)) {
        this.selectedVocabulary.push(word);
        if (!this.themeVocabulary.includes(word)) {
          this.themeVocabulary.push(word);
        }
        this.newVocabulary = '';
        showSuccessMessage('词汇添加成功');
      } else {
        showWarningMessage('词汇已存在');
      }
    },

    // 生成小报
    async generateNews() {
      if (!this.canGenerate) return;

      this.generating = true;
      this.progress = 0;
      this.progressText = '正在准备...';
      this.imageUrl = '';
      this.estimatedTime = 0;

      // 保存API密钥到本地存储
      saveToLocalStorage('apiKey', this.apiKey);

      try {
        // 步骤1: 生成提示词 (0-20%)
        this.progress = 5;
        this.progressText = '正在生成AI提示词...';
        this.estimatedTime = 120; // 预估2分钟

        const prompt = generatePrompt(this.theme, this.title, this.selectedVocabulary);
        this.progress = 20;

        // 步骤2: 创建生成任务 (20-40%)
        this.progressText = '正在创建生成任务...';

        // 使用原始的createTask函数，传入自定义参数
        const response = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`
          },
          body: JSON.stringify({
            model: 'nano-banana-pro',
            input: {
              prompt,
              image_input: [],
              aspect_ratio: this.advancedConfig.aspectRatio || '3:4',
              resolution: this.advancedConfig.resolution || '4K',
              output_format: this.advancedConfig.outputFormat || 'png',
              num_images: 1
            }
          })
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        if (result.code !== 200) {
          throw new Error(result.message || '创建任务失败');
        }

        const taskId = result.data.taskId;
        this.progress = 40;
        this.estimatedTime = 100; // 更新预估时间

        // 步骤3: 轮询任务状态 (40-90%)
        this.progressText = '正在生成图片，请耐心等待...';
        const startTime = Date.now();

        const imageUrl = await pollTaskUntilComplete(taskId, this.apiKey, (progress, text) => {
          this.progress = Math.min(progress, 90);
          this.progressText = text;

          // 更新预估时间
          const elapsed = (Date.now() - startTime) / 1000;
          if (progress > 40) {
            const totalEstimated = (elapsed / (progress - 40)) * 60;
            this.estimatedTime = totalEstimated - elapsed;
          }
        });

        // 步骤4: 完成 (90-100%)
        this.progress = 95;
        this.progressText = '正在保存结果...';

        // 保存结果
        this.saveWork(imageUrl);
        this.imageUrl = imageUrl;

        this.progress = 100;
        this.progressText = '生成完成！';
        this.estimatedTime = 0;

        showSuccessMessage('小报生成成功！');

        // 3秒后清除进度
        setTimeout(() => {
          this.generating = false;
          this.progress = 0;
          this.progressText = '';
        }, 3000);

      } catch (error) {
        console.error('生成失败:', error);
        showErrorMessage('生成失败：' + (error.message || '未知错误'));
        this.generating = false;
        this.progress = 0;
        this.progressText = '';
        this.estimatedTime = 0;
      }
    },

    // 保存作品
    saveWork(imageUrl) {
      if (!this.config.autoSave) return;

      const now = new Date();
      const work = {
        id: generateId(),
        theme: this.theme,
        title: this.title,
        imageUrl: imageUrl,
        createdAt: now.toISOString(),
        createdAtFormatted: this.formatDate(now),
        vocabularyCount: this.selectedVocabulary.length,
        prompt: generatePrompt(this.theme, this.title, this.selectedVocabulary) // 保存提示词用于参考
      };

      // 添加到作品列表开头
      this.works.unshift(work);

      // 限制最大保存数量
      if (this.works.length > this.config.maxWorks) {
        this.works = this.works.slice(0, this.config.maxWorks);
      }

      // 保存到本地存储
      this.saveWorks();
    },

    // 保存作品列表到本地存储
    saveWorks() {
      saveToLocalStorage('works', this.works);
    },

    // 加载作品列表
    loadWorks() {
      const works = getFromLocalStorage('works', []);
      // 为加载的作品添加格式化日期
      this.works = works.map(work => ({
        ...work,
        createdAtFormatted: work.createdAtFormatted || this.formatDate(new Date(work.createdAt))
      }));
    },

    // 查看作品
    viewWork(work) {
      this.imageUrl = work.imageUrl;
      this.theme = work.theme;
      this.title = work.title;

      // 滚动到结果区域
      setTimeout(() => {
        const resultCard = document.querySelector('.result-card');
        if (resultCard) {
          resultCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    },

    // 下载作品
    async downloadWork(work) {
      try {
        const filename = `识字小报_${work.theme}_${work.title}_${Date.now()}.png`;
        await downloadImage(work.imageUrl, filename);
        showSuccessMessage('下载成功！');
      } catch (error) {
        showErrorMessage('下载失败：' + error.message);
      }
    },

    // 下载当前生成的图片
    async downloadImage() {
      if (!this.imageUrl) return;

      try {
        // 方法1：直接创建下载链接
        const link = document.createElement('a');
        link.href = this.imageUrl;
        link.download = `识字小报_${this.theme}_${this.title}_${Date.now()}.png`;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        // 提示用户
        this.$message({
          message: '如果下载未开始，请在新窗口中右键图片另存为',
          type: 'info',
          duration: 5000
        });

        // 同时在新窗口打开图片
        setTimeout(() => {
          window.open(this.imageUrl, '_blank');
        }, 500);

      } catch (error) {
        // 备用方案：直接在新窗口打开
        window.open(this.imageUrl, '_blank');
        this.$message({
          message: '请在新窗口中右键图片选择"图片另存为"',
          type: 'warning',
          duration: 5000
        });
      }
    },

    // 删除作品
    async deleteWork(work) {
      const confirmed = await showConfirmDialog(
        `确定要删除作品《${work.title}》吗？`,
        '确认删除'
      );

      if (confirmed) {
        const index = this.works.findIndex(w => w.id === work.id);
        if (index > -1) {
          this.works.splice(index, 1);
          this.saveWorks();
          showSuccessMessage('删除成功！');
        }
      }
    },

    // 清空所有作品
    async clearAllWorks() {
      if (this.works.length === 0) {
        showWarningMessage('没有可清空的作品');
        return;
      }

      const confirmed = await showConfirmDialog(
        `确定要清空所有 ${this.works.length} 个作品吗？此操作不可恢复！`,
        '确认清空'
      );

      if (confirmed) {
        this.works = [];
        this.saveWorks();
        showSuccessMessage('已清空所有作品！');
      }
    },

    // 重置表单
    resetForm() {
      this.theme = '';
      this.title = '';
      this.themeVocabulary = [];
      this.selectedVocabulary = [];
      this.imageUrl = '';
      this.progress = 0;
      this.progressText = '';
      this.estimatedTime = 0;
    },

    // 复制图片URL
    async copyImageUrl() {
      if (!this.imageUrl) return;

      try {
        // 创建临时输入框
        const input = document.createElement('input');
        input.value = this.imageUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);

        showSuccessMessage('链接已复制到剪贴板！');

        // 提示用户如何使用
        setTimeout(() => {
          this.$alert({
            title: '使用说明',
            message: '链接已复制！您可以：<br>1. 粘贴到浏览器新窗口打开<br>2. 使用下载工具下载<br>3. 在微信等应用中查看',
            dangerouslyUseHTMLString: true
          });
        }, 500);
      } catch (error) {
        // 备用方案：显示链接让用户手动复制
        this.$alert({
          title: '图片链接',
          message: `<textarea readonly style="width: 100%; height: 100px;">${this.imageUrl}</textarea><br>请手动复制上述链接`,
          dangerouslyUseHTMLString: true
        });
      }
    }
  },

  mounted() {
    // 加载保存的数据
    this.loadWorks();
    this.apiKey = getFromLocalStorage('apiKey', '');

    // 加载高级配置
    const savedConfig = getFromLocalStorage('advancedConfig');
    if (savedConfig) {
      this.advancedConfig = { ...this.advancedConfig, ...savedConfig };
    }

    // 添加键盘快捷键
    document.addEventListener('keydown', (e) => {
      // Ctrl/Cmd + Enter 生成
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        if (this.canGenerate) {
          this.generateNews();
        }
      }
      // Ctrl/Cmd + S 下载
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (this.imageUrl) {
          this.downloadImage();
        }
      }
    });

    // 监听页面关闭事件
    window.addEventListener('beforeunload', (e) => {
      if (this.generating) {
        e.preventDefault();
        e.returnValue = '正在生成小报，确定要离开吗？';
        return e.returnValue;
      }
    });
  }
});

// 使用Element Plus
app.use(ElementPlus);

// 全局错误处理
app.config.errorHandler = (err, vm, info) => {
  console.error('Vue错误:', err, info);
  showErrorMessage('发生错误，请刷新页面重试');
};

// 挂载应用
app.mount('#app');