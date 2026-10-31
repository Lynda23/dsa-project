class counter {
    constructor() {
        this.count = 0;
    }

    increment() {
        this.count++;
    }

    decrement() {
        this.count--;
    }

    getvalue() {
        return this.count;
    }
}

export default counter;