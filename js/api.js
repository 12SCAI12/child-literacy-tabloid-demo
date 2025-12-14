// API调用模块

/**
 * 创建图片生成任务
 * @param {string} prompt - AI提示词
 * @param {string} apiKey - API密钥
 * @returns {Promise<string>} 任务ID
 */
async function createTask(prompt, apiKey) {
  try {
    const response = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'nano-banana-pro',
        input: {
          prompt,
          image_input: [],
          aspect_ratio: '3:4', // A4竖版比例
          resolution: '4K',
          output_format: 'png',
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

    return result.data.taskId;
  } catch (error) {
    console.error('创建任务失败:', error);
    throw error;
  }
}

/**
 * 查询任务状态
 * @param {string} taskId - 任务ID
 * @param {string} apiKey - API密钥
 * @returns {Promise<Object>} 任务状态信息
 */
async function checkTaskStatus(taskId, apiKey) {
  try {
    const response = await fetch(`https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${taskId}`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
    }

    const result = await response.json();

    if (result.code !== 200) {
      throw new Error(result.message || '查询任务状态失败');
    }

    return result.data;
  } catch (error) {
    console.error('查询任务状态失败:', error);
    throw error;
  }
}

/**
 * 轮询任务状态直到完成
 * @param {string} taskId - 任务ID
 * @param {string} apiKey - API密钥
 * @param {Function} onProgress - 进度回调函数
 * @returns {Promise<string>} 生成的图片URL
 */
async function pollTaskUntilComplete(taskId, apiKey, onProgress) {
  const maxAttempts = 60; // 最多轮询60次（5分钟）
  const delay = 5000; // 每5秒查询一次
  let attempts = 0;

  while (attempts < maxAttempts) {
    attempts++;

    try {
      const status = await checkTaskStatus(taskId, apiKey);

      // 更新进度（40%-90%之间）
      if (onProgress) {
        const progress = Math.min(40 + (attempts / maxAttempts) * 50, 90);
        onProgress(Math.floor(progress), `正在生成图片... (${attempts}/${maxAttempts})`);
      }

      if (status.state === 'success') {
        const result = JSON.parse(status.resultJson);
        if (result.resultUrls && result.resultUrls.length > 0) {
          return result.resultUrls[0];
        } else {
          throw new Error('生成成功但未获取到图片URL');
        }
      } else if (status.state === 'fail') {
        throw new Error(status.failMsg || '图片生成失败');
      } else if (status.state === 'pending' || status.state === 'running') {
        // 继续等待
        console.log(`任务状态: ${status.state}, 等待中...`);
      } else {
        console.log(`未知状态: ${status.state}, 继续等待...`);
      }

      // 等待下一次查询
      await new Promise(resolve => setTimeout(resolve, delay));

    } catch (error) {
      // 如果是网络错误或其他临时错误，可以重试
      if (attempts < maxAttempts) {
        console.warn(`查询失败，正在重试 (${attempts}/${maxAttempts}):`, error.message);
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        throw error;
      }
    }
  }

  throw new Error('任务超时，请稍后重试');
}

/**
 * 使用自定义配置创建图片生成任务
 * @param {string} prompt - AI提示词
 * @param {string} apiKey - API密钥
 * @param {Object} config - 配置选项
 * @returns {Promise<string>} 任务ID
 */
async function createTaskWithConfig(prompt, apiKey, config) {
  try {
    const response = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'nano-banana-pro',
        input: {
          prompt,
          image_input: [],
          aspect_ratio: config.aspectRatio || '3:4',
          resolution: config.resolution || '4K',
          output_format: config.outputFormat || 'png',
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

    return result.data.taskId;
  } catch (error) {
    console.error('创建任务失败:', error);
    throw error;
  }
}

/**
 * 将图片URL转换为可下载的Blob
 * @param {string} imageUrl - 图片URL
 * @returns {Promise<Blob>} 图片Blob对象
 */
async function imageUrlToBlob(imageUrl) {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) {
      throw new Error(`下载图片失败: ${response.status}`);
    }
    return await response.blob();
  } catch (error) {
    console.error('转换图片失败:', error);
    throw error;
  }
}

/**
 * 下载图片到本地
 * @param {string} imageUrl - 图片URL
 * @param {string} filename - 文件名
 * @returns {Promise<void>}
 */
async function downloadImage(imageUrl, filename) {
  try {
    // 方法1：尝试直接下载（如果URL支持跨域）
    const link = document.createElement('a');
    link.href = imageUrl;
    link.download = filename || `识字小报_${Date.now()}.png`;
    link.target = '_blank'; // 在新窗口打开
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // 方法2：如果直接下载失败，尝试在新窗口打开
    setTimeout(() => {
      const newWindow = window.open(imageUrl, '_blank');
      if (!newWindow) {
        // 如果弹出窗口被阻止，提示用户
        alert('请右键点击图片并选择"图片另存为"来下载图片');
      }
    }, 500);

    console.log('图片下载请求已发送');
  } catch (error) {
    console.error('下载图片失败:', error);
    // 备用方案：在新窗口打开图片
    window.open(imageUrl, '_blank');
    throw error;
  }
}