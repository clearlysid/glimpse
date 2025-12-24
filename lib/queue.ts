type ProcessingTask = {
  id: string;
  imageUri: string;
  resolve: (result: string) => void;
  reject: (error: Error) => void;
};

type ProcessorFn = (imageUri: string) => Promise<string>;

class ProcessingQueue {
  private queue: ProcessingTask[] = [];
  private processing = false;
  private processor: ProcessorFn | null = null;

  setProcessor(fn: ProcessorFn) {
    this.processor = fn;
  }

  async add(imageUri: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const task: ProcessingTask = {
        id: Date.now().toString(),
        imageUri,
        resolve,
        reject,
      };
      this.queue.push(task);
      this.processNext();
    });
  }

  private async processNext() {
    if (this.processing || this.queue.length === 0 || !this.processor) {
      return;
    }

    this.processing = true;
    const task = this.queue.shift()!;

    try {
      const result = await this.processor(task.imageUri);
      task.resolve(result);
    } catch (error) {
      task.reject(error as Error);
    } finally {
      this.processing = false;
      this.processNext();
    }
  }

  get pending() {
    return this.queue.length;
  }
}

export const processingQueue = new ProcessingQueue();
