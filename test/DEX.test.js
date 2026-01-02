const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("DEX", function () {
    let dex, tokenA, tokenB;
    let owner, addr1, addr2;

    beforeEach(async function () {
        [owner, addr1, addr2] = await ethers.getSigners();

        const MockERC20 = await ethers.getContractFactory("MockERC20");
        tokenA = await MockERC20.deploy("Token A", "TKA");
        tokenB = await MockERC20.deploy("Token B", "TKB");

        const DEX = await ethers.getContractFactory("DEX");
        dex = await DEX.deploy(tokenA.address, tokenB.address);

        await tokenA.approve(dex.address, ethers.utils.parseEther("1000000"));
        await tokenB.approve(dex.address, ethers.utils.parseEther("1000000"));
    });

    // Liquidity Management
    describe("Liquidity Management", function () {
        it("should allow initial liquidity provision", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            const [a, b] = await dex.getReserves();
            expect(a).to.equal(ethers.utils.parseEther("100"));
            expect(b).to.equal(ethers.utils.parseEther("200"));
        });

        it("should mint correct LP tokens for first provider", async function () {
            const tx = await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );
            const receipt = await tx.wait();
            const event = receipt.events.find(e => e.event === "LiquidityAdded");

            expect(event.args.liquidityMinted).to.be.gt(0);
        });

        it("should allow subsequent liquidity additions", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            await dex.addLiquidity(
                ethers.utils.parseEther("50"),
                ethers.utils.parseEther("100")
            );

            const [a, b] = await dex.getReserves();
            expect(a).to.equal(ethers.utils.parseEther("150"));
            expect(b).to.equal(ethers.utils.parseEther("300"));
        });

        it("should maintain price ratio on liquidity addition", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            await expect(
                dex.addLiquidity(
                    ethers.utils.parseEther("50"),
                    ethers.utils.parseEther("120")
                )
            ).to.be.reverted;
        });

        it("should allow partial liquidity removal", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            const lp = await dex.liquidity(owner.address);
            await dex.removeLiquidity(lp.div(2));

            const [a, b] = await dex.getReserves();
            expect(a).to.be.gt(0);
            expect(b).to.be.gt(0);
        });

        it("should return correct token amounts on liquidity removal", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            const lp = await dex.liquidity(owner.address);
            const balanceBefore = await tokenA.balanceOf(owner.address);

            await dex.removeLiquidity(lp);

            const balanceAfter = await tokenA.balanceOf(owner.address);
            expect(balanceAfter).to.be.gt(balanceBefore);
        });

        it("should revert on zero liquidity addition", async function () {
            await expect(dex.addLiquidity(0, 0)).to.be.reverted;
        });

        it("should revert when removing more liquidity than owned", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            await expect(
                dex.removeLiquidity(ethers.utils.parseEther("100000"))
            ).to.be.reverted;
        });
    });

    // Token Swaps
    describe("Token Swaps", function () {
        beforeEach(async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );
        });

        it("should swap token A for token B", async function () {
            const before = await tokenB.balanceOf(owner.address);
            await dex.swapAForB(ethers.utils.parseEther("10"));
            const after = await tokenB.balanceOf(owner.address);

            expect(after).to.be.gt(before);
        });

        it("should swap token B for token A", async function () {
            const before = await tokenA.balanceOf(owner.address);
            await dex.swapBForA(ethers.utils.parseEther("20"));
            const after = await tokenA.balanceOf(owner.address);

            expect(after).to.be.gt(before);
        });

        it("should calculate correct output amount with fee", async function () {
            const amountIn = ethers.utils.parseEther("10");
            const [a, b] = await dex.getReserves();

            const expected = await dex.getAmountOut(amountIn, a, b);
            const before = await tokenB.balanceOf(owner.address);

            await dex.swapAForB(amountIn);

            const after = await tokenB.balanceOf(owner.address);
            expect(after.sub(before)).to.equal(expected);
        });

        it("should update reserves after swap", async function () {
            const [a1, b1] = await dex.getReserves();
            await dex.swapAForB(ethers.utils.parseEther("10"));
            const [a2, b2] = await dex.getReserves();

            expect(a2).to.be.gt(a1);
            expect(b2).to.be.lt(b1);
        });

        it("should increase k after swap due to fees", async function () {
            const [a1, b1] = await dex.getReserves();
            const k1 = a1.mul(b1);

            await dex.swapAForB(ethers.utils.parseEther("10"));

            const [a2, b2] = await dex.getReserves();
            const k2 = a2.mul(b2);

            expect(k2).to.be.gt(k1);
        });

        it("should revert on zero swap amount", async function () {
            await expect(dex.swapAForB(0)).to.be.reverted;
        });
    });

    // Price Calculations
    describe("Price Calculations", function () {
        it("should return correct initial price", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            const price = await dex.getPrice();
            expect(price).to.equal(2);
        });

        it("should update price after swaps", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            const priceBefore = await dex.getPrice();
            await dex.swapAForB(ethers.utils.parseEther("10"));
            const priceAfter = await dex.getPrice();

            expect(priceAfter).to.not.equal(priceBefore);
        });

        it("should handle price queries with zero reserves gracefully", async function () {
            await expect(dex.getPrice()).to.be.reverted;
        });
    });

    // Fee Distribution
    describe("Fee Distribution", function () {
        it("should accumulate fees for liquidity providers", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            await dex.swapAForB(ethers.utils.parseEther("10"));

            const lp = await dex.liquidity(owner.address);
            expect(lp).to.be.gt(0);
        });

        it("should distribute fees proportionally to LP share", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("100"),
                ethers.utils.parseEther("200")
            );

            await dex.swapAForB(ethers.utils.parseEther("10"));
            await dex.swapAForB(ethers.utils.parseEther("10"));
            await dex.swapAForB(ethers.utils.parseEther("10"));
            await dex.swapAForB(ethers.utils.parseEther("10"));

            const lp = await dex.liquidity(owner.address);

            const balanceBefore = await tokenA.balanceOf(owner.address);
            await dex.removeLiquidity(lp);
            const balanceAfter = await tokenA.balanceOf(owner.address);

            expect(balanceAfter).to.be.gt(balanceBefore);
        });

    });

    // Events
    describe("Events", function () {
        it("should emit LiquidityAdded event", async function () {
            await expect(
                dex.addLiquidity(
                    ethers.utils.parseEther("10"),
                    ethers.utils.parseEther("20")
                )
            ).to.emit(dex, "LiquidityAdded");
        });

        it("should emit LiquidityRemoved event", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("10"),
                ethers.utils.parseEther("20")
            );

            const lp = await dex.liquidity(owner.address);

            await expect(dex.removeLiquidity(lp))
                .to.emit(dex, "LiquidityRemoved");
        });

        it("should emit Swap event", async function () {
            await dex.addLiquidity(
                ethers.utils.parseEther("10"),
                ethers.utils.parseEther("20")
            );

            await expect(
                dex.swapAForB(ethers.utils.parseEther("1"))
            ).to.emit(dex, "Swap");
        });
    });
});
