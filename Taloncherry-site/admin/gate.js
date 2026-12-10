(function () {
    // The Study opens straight into the CMS. Its GitHub sign-in is the real lock;
    // no names or passwords (or hashes of them) live in this public file.
    const KEY = "tc.study";

    function go(options) {
        const done = options && options.onSuccess;
        if (typeof done === "function") done();
    }

    document.addEventListener("keydown", function (event) {
        if (event.altKey && event.shiftKey && (event.key === "A" || event.key === "a")) {
            event.preventDefault();
            go({ onSuccess: window.TalonStudy && window.TalonStudy.afterUnlock });
        }
    });

    window.TalonStudy = {
        KEY: KEY,
        isOpen: function () { return true; },
        openModal: go,
        afterHome: function () {
            window.location.href = "admin/";
        }
    };
    window.TalonStudy.afterUnlock = window.TalonStudy.afterHome;
})();
